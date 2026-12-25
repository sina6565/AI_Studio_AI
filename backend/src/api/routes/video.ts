/**
 * SINA Video Router API (VIDEO_ROUTER_ENABLED=true; off by default).
 *
 *   GET  /engines   (public) the engine registry as a browser may see it (no env names, no tokens)
 *   GET  /health    (public) each enabled engine's Hugging Face runtime stage (cached 2 min)
 *   POST /prompt    (auth) video idea (any language) → one English shot prompt (free chat route, rules fallback)
 *   POST /ticket    (auth)   { adGateToken? } -> consumes the mandatory video ad view -> one-video ticket
 *   POST /complete  (auth)   { ticket, engineId? } -> the browser made the video; the ticket is spent
 *   POST /route     (auth)   { prompt, seconds?, aspect?, negativePrompt?, seed?, engineId?, ticket? | adGateToken? }
 *                            server-side fallback through the engines -> { engine, attempts, video: data URL }
 *
 * The ad gate (VIDEO_AD_GATE_ENABLED, monetization/jobBilling.needsAdGate) is
 * enforced here on the server before any engine runs: /ticket and /route
 * consume the same one-time ad-gate token as POST /jobs video_generation.
 */
import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../../types';
import { consumeAdGateToken, readAdGateToken, releaseAdGateToken } from '../../monetization/ads/adGate';
import { needsAdGate } from '../../monetization/jobBilling';
import { enabledEngines, enginePlan, isRouterEnabled, listEngines, publicEngine } from '../../video/registry';
import { hubHealth, isStageDown, routeVideo, VideoRouterError } from '../../video/router';
import { checkTicket, issueTicket, spendTicket } from '../../video/tickets';
import { enhanceVideoPrompt, TextGenerator } from '../../video/promptEnhancer';
import providerRegistry from '../../providers/registry';

const router = Router();
const JOB_TYPE = 'video_generation';

const routeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: () => Number(process.env.VIDEO_ROUTER_RATE_LIMIT_PER_MINUTE || 6),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many video requests. Please wait a minute.' } },
});

function requireEnabled(_req: Request, _res: Response, next: NextFunction): void {
  if (!isRouterEnabled()) {
    next(new AppError('VIDEO_ROUTER_DISABLED', 'The video router is not enabled', 404));
    return;
  }
  next();
}

const ticketError = (problem: string) => {
  const status = problem === 'VIDEO_TICKET_USED' ? 409 : problem === 'VIDEO_TICKET_EXPIRED' ? 410 : 403;
  const err = new AppError(problem, problem === 'VIDEO_TICKET_USED' ? 'This video ticket was already used. Watch a new ad.' : problem === 'VIDEO_TICKET_EXPIRED' ? 'This video ticket expired. Watch a new ad.' : 'This video ticket is not valid.', status, { earnUrl: '/earn-credits' });
  (err as { publicDetails?: boolean }).publicDetails = true;
  return err;
};

router.get('/engines', (_req, res) => {
  const enabled = isRouterEnabled();
  res.json({
    success: true,
    data: {
      enabled,
      jobType: JOB_TYPE,
      engines: enabled ? listEngines().map(publicEngine) : [],
    },
  });
});

router.get('/health', requireEnabled, async (_req, res, next) => {
  try {
    const check = hubHealth();
    const engines = await Promise.all(enabledEngines().map(async (e) => {
      const stage = await check(e);
      return { id: e.id, name: e.name, stage, up: stage === null ? null : !isStageDown(stage) && stage !== 'NOT_FOUND' };
    }));
    res.json({ success: true, data: { engines, checkedAt: new Date().toISOString() } });
  } catch (e) { next(e); }
});

router.post('/ticket', authenticateToken, requireEnabled, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    const gate = await needsAdGate(user.userId, JOB_TYPE, user.role);
    if (gate) {
      await consumeAdGateToken(user.userId, JOB_TYPE, readAdGateToken(req.body, req.get('x-ad-gate-token')), `video-router:${randomUUID()}`);
    }
    const preferred = typeof req.body?.engineId === 'string' ? req.body.engineId : undefined;
    const { ticket, expiresAt } = issueTicket(user.userId, gate);
    res.status(201).json({
      success: true,
      data: { ticket, expiresAt, adGateConsumed: gate, engines: enginePlan(preferred).map(publicEngine) },
    });
  } catch (e) { next(e); }
});

router.post('/complete', authenticateToken, requireEnabled, (req: AuthenticatedRequest, res, next) => {
  try {
    const checked = checkTicket(req.body?.ticket, req.user!.userId);
    if (!checked.ok) throw ticketError(checked.problem);
    if (!spendTicket(checked.claims)) throw ticketError('VIDEO_TICKET_USED');
    res.json({ success: true, data: { spent: true } });
  } catch (e) { next(e); }
});

const routeSchema = z.object({
  prompt: z.string().trim().min(3).max(1000),
  negativePrompt: z.string().trim().max(500).optional(),
  seconds: z.number().min(1).max(30).optional(),
  aspect: z.enum(['16:9', '9:16', '1:1']).optional(),
  seed: z.number().int().min(0).max(2_147_483_647).optional(),
  engineId: z.string().trim().max(48).optional(),
  ticket: z.string().max(600).optional(),
  adGateToken: z.string().max(200).optional(),
});

const promptLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: () => Number(process.env.VIDEO_PROMPT_RATE_LIMIT_PER_MINUTE || 12),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many prompt requests. Please wait a minute.' } },
});
const promptSchema = z.object({
  prompt: z.string().trim().min(1).max(1000),
  style: z.string().trim().max(40).optional(),
}).strict();

/** Video idea (any language) → one English shot prompt for the free engines (free chat route, rule-based fallback). */
router.post('/prompt', authenticateToken, requireEnabled, promptLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = promptSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), 400);
    // The full free text pool (Gemini → OpenRouter :free → HF → … → keyless Pollinations last).
    const textPool = providerRegistry.getAvailableProviders().find((p) => p.name === 'provider-pool' && typeof p.generateText === 'function');
    const generator = process.env.VIDEO_PROMPT_LLM_ENABLED === 'false' ? undefined : (textPool as TextGenerator | undefined);
    const result = await enhanceVideoPrompt(parsed.data.prompt, {
      style: parsed.data.style, generator, timeoutMs: Number(process.env.VIDEO_PROMPT_TIMEOUT_MS) || 15000,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.post('/route', authenticateToken, requireEnabled, routeLimiter, async (req: AuthenticatedRequest, res, next) => {
  let gateSession: { sessionId: string; jobId: string } | null = null;
  try {
    const parsed = routeSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new AppError('VALIDATION_ERROR', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), 400);
    const body = parsed.data;
    const user = req.user!;

    // The ad gate, before any engine runs: a ticket from /ticket, or a fresh ad-gate token.
    let ticketClaims: ReturnType<typeof checkTicket> | null = null;
    if (body.ticket) {
      ticketClaims = checkTicket(body.ticket, user.userId);
      if (!ticketClaims.ok) throw ticketError(ticketClaims.problem);
    } else if (await needsAdGate(user.userId, JOB_TYPE, user.role)) {
      const jobId = `video-router:${randomUUID()}`;
      const { sessionId } = await consumeAdGateToken(user.userId, JOB_TYPE, readAdGateToken(req.body, req.get('x-ad-gate-token')), jobId);
      gateSession = { sessionId, jobId };
    }

    const controller = new AbortController();
    req.on('close', () => { if (!res.headersSent) controller.abort(); });
    const result = await routeVideo({
      prompt: body.prompt, negativePrompt: body.negativePrompt, seconds: body.seconds, aspect: body.aspect, seed: body.seed, engineId: body.engineId,
    }, { signal: controller.signal });

    if (ticketClaims?.ok) spendTicket(ticketClaims.claims);
    gateSession = null; // the ad view unlocked this video
    res.json({
      success: true,
      data: {
        engine: result.engine,
        attempts: result.attempts.map(({ engineId, engineName, code, ms }) => ({ engineId, engineName, code, ms })),
        contentType: result.contentType,
        sizeBytes: result.bytes.length,
        video: `data:${result.contentType};base64,${result.bytes.toString('base64')}`,
      },
    });
  } catch (e) {
    // No video: give the ad view back so the user can retry without another ad (a ticket simply stays unspent).
    if (gateSession) await releaseAdGateToken(gateSession.sessionId, gateSession.jobId);
    if (e instanceof VideoRouterError) {
      const err = new AppError(e.code, e.message, e.statusCode, {
        attempts: e.attempts.map(({ engineId, engineName, code }) => ({ engineId, engineName, code })),
      });
      (err as { publicDetails?: boolean }).publicDetails = true;
      next(err);
      return;
    }
    next(e);
  }
});

export default router;

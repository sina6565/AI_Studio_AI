/**
 * Credits + rewarded ads, mounted at /api/v1/credits.
 *
 *  GET  /balance                       (auth) balance, today's grant, ad counters
 *  GET  /history?limit=                (auth) ledger entries, newest first
 *  GET  /costs                         (public) credit price per job type
 *  GET  /ads/providers                 (auth) which ad networks are on (+ client config)
 *  GET  /policy                        (public) Plus-only / free-with-credits / ad-gated job types
 *  POST /ads/start {provider,placement} (auth) server-issued session + one-time nonce
 *                                      placement "gate:video_generation" = mandatory video ad (no credits)
 *  POST /ads/complete {sessionId,nonce,payload} (auth) provider-verified payout
 *  GET  /ads/sessions?limit=           (auth) recent ad sessions
 *  GET  /ads/sessions/:id              (auth) one session (poll after AdMob SSV)
 *  GET  /ads/callback/admob            (Google -> server) AdMob SSV callback
 */

import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../../types/errors';
import logger from '../../utils/logger';
import { getMonetizationConfig } from '../../monetization/config';
import { creditLedger } from '../../monetization/CreditLedger';
import { adRewardService, AdRewardError } from '../../monetization/ads/AdRewardService';
import { AdMobSsvProvider } from '../../monetization/ads/admobSsv';
import { policyView } from '../../monetization/policy';

const router = Router();

const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');

router.get('/costs', (_req, res) => {
  const cfg = getMonetizationConfig();
  res.json({ success: true, data: { costs: cfg.jobCosts, enforcement: cfg.creditsEnforced } });
});

// Public: who may run what (Plus-only, free with credits, ad-gated) and which switches are on.
router.get('/policy', (_req, res) => {
  const cfg = getMonetizationConfig();
  res.json({
    success: true,
    data: {
      ...policyView({
        plusGatingEnabled: cfg.plusGatingEnabled,
        adGateEnabled: cfg.adGate.enabled,
        adGateExemptPlus: cfg.adGate.exemptPlus,
        creditsEnforced: cfg.creditsEnforced,
      }),
      costs: cfg.jobCosts,
      adGateTtlSeconds: cfg.adGate.ttlSeconds,
    },
  });
});

// AdMob SSV: called by Google without our bearer token; authenticity comes
// from the ECDSA signature. Must stay above router.use(authenticateToken).
const admobLimiter = rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false });
router.get('/ads/callback/admob', admobLimiter, async (req: Request, res: Response) => {
  const rawQuery = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?') + 1) : '';
  const provider = adRewardService.getProvider('admob') as AdMobSsvProvider | undefined;
  if (!provider || !provider.isEnabled()) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'AdMob SSV is not enabled' } });
    return;
  }
  try {
    const sig = await provider.verifySignature(rawQuery);
    if (!sig.ok) {
      res.status(403).json({ success: false, error: { code: 'AD_SIGNATURE_INVALID', message: sig.reason } });
      return;
    }
    // AdMob's "Verify URL" button sends a signed request without custom_data.
    if (!sig.parsed?.params.get('custom_data')) {
      res.json({ success: true, data: { verified: true, test: true } });
      return;
    }
    const result = await adRewardService.completeFromAdmobCallback(rawQuery);
    res.json({ success: true, data: { sessionId: result.sessionId, credited: result.credited } });
  } catch (error) {
    const code = (error as AdRewardError)?.code;
    // Google retries non-2xx callbacks; a replay or a used session is final.
    if (code === 'AD_NONCE_USED' || code === 'AD_REPLAYED') {
      res.json({ success: true, data: { duplicate: true } });
      return;
    }
    const status = (error as AdRewardError)?.statusCode || 500;
    if (status >= 500) logger.error('[Ads] AdMob callback failed', error);
    res.status(status).json({ success: false, error: { code: code || 'INTERNAL_SERVER_ERROR', message: 'Callback rejected' } });
  }
});

router.use(authenticateToken);

const adLimiter = rateLimit({
  windowMs: 60_000,
  max: () => getMonetizationConfig().ads.rateLimitPerMinute,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => (req as AuthenticatedRequest).user?.userId || req.ip || 'anon',
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many ad requests. Slow down a little.' } },
});

router.get('/balance', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ success: true, data: await creditLedger.getBalance(req.user!.userId) });
  } catch (error) { next(error); }
});

router.get('/history', async (req: AuthenticatedRequest, res, next) => {
  try {
    const limit = Number.parseInt(String(req.query.limit ?? '50'), 10) || 50;
    const items = await creditLedger.history(req.user!.userId, limit);
    res.json({ success: true, data: items.map(({ idempotencyKey: _k, ...rest }) => rest) });
  } catch (error) { next(error); }
});

router.get('/ads/providers', (_req, res) => {
  const cfg = getMonetizationConfig();
  res.json({
    success: true,
    data: {
      providers: adRewardService.listProviders().map((p) => ({ ...p, limits: adRewardService.limitsFor(p.id) })),
      paused: cfg.ads.paused,
      rewardCredits: cfg.ads.rewardCredits,
      dailyCap: cfg.ads.dailyCapPerUser,
      minWatchSeconds: cfg.ads.minWatchSeconds,
    },
  });
});

router.post('/ads/start', adLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const provider = str(req.body?.provider, 40);
    if (!provider) throw new AppError('INVALID_INPUT', 'provider is required', 400);
    const result = await adRewardService.start(req.user!.userId, provider, str(req.body?.placement, 40) || undefined);
    res.status(201).json({ success: true, data: result });
  } catch (error) { next(error); }
});

router.post('/ads/complete', adLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const sessionId = str(req.body?.sessionId, 64);
    const nonce = str(req.body?.nonce, 128);
    if (!sessionId || !nonce) throw new AppError('INVALID_INPUT', 'sessionId and nonce are required', 400);
    const raw = req.body?.payload;
    const payload = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const result = await adRewardService.complete(req.user!.userId, sessionId, nonce, payload);
    res.json({ success: true, data: result });
  } catch (error) { next(error); }
});

router.get('/ads/sessions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const limit = Number.parseInt(String(req.query.limit ?? '20'), 10) || 20;
    res.json({ success: true, data: await adRewardService.listSessions(req.user!.userId, limit) });
  } catch (error) { next(error); }
});

router.get('/ads/sessions/:id', async (req: AuthenticatedRequest, res, next: NextFunction) => {
  try {
    const s = await adRewardService.getSession(req.user!.userId, req.params.id);
    if (!s) throw new AppError('NOT_FOUND', 'Ad session not found', 404);
    res.json({ success: true, data: s });
  } catch (error) { next(error); }
});

export default router;

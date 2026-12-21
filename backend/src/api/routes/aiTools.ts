import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { FinderError, getAiToolFinder, TOOL_TYPES } from '../../aiTools/TaaftClient';

/**
 * Find an AI tool / model / MCP server for a task, from the public There's An
 * AI For That catalogue (read-only; nothing is run). OFF unless
 * AI_TOOL_FINDER_ENABLED=true.
 *
 * GET /api/v1/ai-tools/find?task=persian+text+to+speech&kind=tools|models|mcps&type=apis&limit=8
 *   → { success, data: { source, query, kind, cached, items: [{ name, slug, task, summary, url, websiteUrl }] } }
 * GET /api/v1/ai-tools/status → { enabled, usage }
 */
const router = Router();
router.use(authenticateToken);

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.AI_TOOL_FINDER_RATE_LIMIT_PER_MINUTE || 6),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: any) => String(req.user?.userId || req.ip),
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many searches. Please wait a minute.' } },
});

const querySchema = z.object({
  task: z.string().trim().min(2).max(200),
  kind: z.enum(['tools', 'models', 'mcps']).optional(),
  type: z.enum(TOOL_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

router.get('/status', (_req: AuthenticatedRequest, res: Response) => {
  const finder = getAiToolFinder();
  res.json({ success: true, data: { enabled: finder.enabled, source: 'theresanaiforthat.com', usage: finder.usage() } });
});

router.get('/find', limiter, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: 'INVALID_INPUT', message: 'task (2-200 characters) is required; kind is tools, models or mcps' } });
    return;
  }
  try {
    const data = await getAiToolFinder().find(parsed.data);
    res.json({ success: true, data });
  } catch (error) {
    if (error instanceof FinderError) {
      if (error.retryAfterSec) res.setHeader('Retry-After', String(error.retryAfterSec));
      res.status(error.statusCode).json({ success: false, error: { code: error.code, message: error.message } });
      return;
    }
    res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'AI tool search failed' } });
  }
});

export default router;

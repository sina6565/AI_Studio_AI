/**
 * Telegram channel discount, mounted at /api/v1/telegram (docs/TELEGRAM_DISCOUNT.md).
 *
 *  GET  /config   (public) whether the discount is on, its percent and the channel link
 *  GET  /status   (auth)   linked? member? eligible? (poll mode: reads pending bot messages first)
 *  POST /link     (auth)   one-time deep link https://t.me/<bot>?start=<code>
 *  POST /webhook  (Telegram, secret header) only when TELEGRAM_UPDATES_MODE=webhook
 *
 * Everything answers 503 TELEGRAM_DISABLED (and /config says enabled:false)
 * unless TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID are set.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { getTelegramConfig } from '../../telegram/config';
import { TelegramDisabledError, checkWebhookSecret, createLinkCode, processUpdate, syncUpdates, telegramStatus } from '../../telegram/discount';
import { PLUS_PLAN_IDS, priceFor } from '../../monetization/pricing';
import { now as clockNow } from '../../monetization/clock';
import logger from '../../utils/logger';

const router = Router();

const userLimiter = rateLimit({
  windowMs: 60_000,
  max: Number(process.env.TELEGRAM_RATE_LIMIT_PER_MINUTE || 10),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthenticatedRequest).user?.userId || req.ip || 'anon',
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many Telegram requests. Please wait a minute.' } },
});

router.get('/config', (_req, res) => {
  const cfg = getTelegramConfig();
  res.json({ success: true, data: { enabled: cfg.enabled, discountPercent: cfg.enabled ? cfg.discountPercent : 0, channelUrl: cfg.enabled ? cfg.channelUrl : '' } });
});

router.post('/webhook', async (req, res) => {
  if (!checkWebhookSecret(req.get('x-telegram-bot-api-secret-token'))) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } });
    return;
  }
  try {
    await processUpdate(req.body);
  } catch (error) {
    logger.warn('[Telegram] webhook update failed', { error: (error as Error).message });
  }
  // Always 200 so Telegram does not retry an update we already looked at.
  res.json({ ok: true });
});

router.use(authenticateToken);

router.post('/link', userLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({ success: true, data: await createLinkCode(req.user!.userId) });
  } catch (error) { next(error); }
});

router.get('/status', userLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cfg = getTelegramConfig();
    if (!cfg.enabled) throw new TelegramDisabledError();
    await syncUpdates().catch((error) => logger.warn('[Telegram] getUpdates failed', { error: (error as Error).message }));
    const status = await telegramStatus(req.user!.userId);
    const now = clockNow();
    const prices = status.eligible
      ? PLUS_PLAN_IDS.map((id) => ({
        id,
        IRT: priceFor(id, 'IRT', now, process.env, cfg.discountPercent),
        USD: priceFor(id, 'USD', now, process.env, cfg.discountPercent),
      }))
      : [];
    res.json({ success: true, data: { ...status, prices } });
  } catch (error) { next(error); }
});

export default router;

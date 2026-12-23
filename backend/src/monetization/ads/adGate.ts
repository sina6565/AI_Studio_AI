/**
 * Ad gate: a mandatory, server-verified rewarded-ad view before each ad-gated
 * job (video generation, policy.ts AD_GATED_JOB_TYPES).
 *
 * Flow (web + mobile):
 *   1. POST /credits/ads/start   {provider, placement: "gate:video_generation"}
 *   2. the ad runs; it is verified on the existing paths (POST /credits/ads/complete
 *      for dev-mock / AdSense H5 / Tapsell / Adivery, or the AdMob SSV callback)
 *   3. POST /jobs {type: "video_generation", input, adGateToken: "<sessionId>.<nonce>"}
 *      (or header X-Ad-Gate-Token, or /generate/video with adGateToken in the body)
 *
 * The token is one-time (atomic consume in the store), short-lived (completed
 * within AD_GATE_TOKEN_TTL_SECONDS, default 10 min), bound to the user who
 * started the ad and to the job type in its placement. If the job is then not
 * created (validation, credits, queue), the view is released for a retry.
 */

import { AppError } from '../../types/errors';
import { getMonetizationConfig } from '../config';
import { getCreditStore } from '../store';
import { adGatePlacement } from '../policy';
import { hashNonce } from './AdRewardService';

export class AdGateError extends AppError {
  constructor(code: string, message: string, status: number, details?: Record<string, unknown>) {
    super(code, message, status, details);
    this.name = 'AdGateError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

const MESSAGES = {
  AD_REQUIRED: {
    en: 'Watch a short ad to generate this video.',
    fa: 'برای ساخت این ویدیو، یک تبلیغ کوتاه ببینید.',
  },
  AD_GATE_INVALID: {
    en: 'This ad confirmation is not valid for this video. Watch the ad again.',
    fa: 'تأیید این تبلیغ برای این ویدیو معتبر نیست. دوباره تبلیغ را ببینید.',
  },
  AD_GATE_NOT_VERIFIED: {
    en: 'The ad has not been confirmed yet.',
    fa: 'تبلیغ هنوز تأیید نشده است.',
  },
  AD_GATE_USED: {
    en: 'This ad view was already used for another video. Watch a new ad.',
    fa: 'این تبلیغ قبلاً برای یک ویدیوی دیگر استفاده شده است. یک تبلیغ تازه ببینید.',
  },
  AD_GATE_EXPIRED: {
    en: 'This ad view expired. Watch a new ad.',
    fa: 'زمان این تبلیغ تمام شده است. یک تبلیغ تازه ببینید.',
  },
} as const;
type GateCode = keyof typeof MESSAGES;

function fail(code: GateCode, status: number, jobType: string): never {
  throw new AdGateError(code, MESSAGES[code].en, status, {
    jobType,
    placement: adGatePlacement(jobType),
    messages: MESSAGES[code],
    earnUrl: '/earn-credits',
  });
}

/** Token from the request: body `adGateToken` wins over the `X-Ad-Gate-Token` header. */
export function readAdGateToken(body: unknown, header: unknown): string | undefined {
  const fromBody = body && typeof body === 'object' ? (body as Record<string, unknown>).adGateToken : undefined;
  const value = typeof fromBody === 'string' && fromBody ? fromBody : typeof header === 'string' ? header : undefined;
  return value ? value.slice(0, 200) : undefined;
}

/** Splits `<sessionId>.<nonce>`; null when malformed. */
export function parseAdGateToken(token: unknown): { sessionId: string; nonce: string } | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const sessionId = token.slice(0, dot);
  const nonce = token.slice(dot + 1);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(sessionId) || !/^[A-Za-z0-9_-]{8,128}$/.test(nonce)) return null;
  return { sessionId, nonce };
}

/**
 * Consume one verified ad view for one job. Throws an AdGateError (403/409/410)
 * when there is no usable view. Returns the session id so the caller can
 * release it if the job is not created after all.
 */
export async function consumeAdGateToken(
  userId: string,
  jobType: string,
  token: unknown,
  jobId: string,
  now = new Date(),
): Promise<{ sessionId: string }> {
  const parsed = parseAdGateToken(token);
  if (!parsed) fail('AD_REQUIRED', 403, jobType);
  const placement = adGatePlacement(jobType);
  const { ttlSeconds } = getMonetizationConfig().adGate;
  const store = getCreditStore();
  const nonceHash = hashNonce(parsed.nonce);
  const completedAfter = new Date(now.getTime() - ttlSeconds * 1000);
  const consumed = await store.consumeAdGate(parsed.sessionId, nonceHash, userId, placement, completedAfter, jobId, now);
  if (consumed) return { sessionId: parsed.sessionId };

  // Explain why (the consume above is the only thing that grants access).
  const s = await store.getAdSession(parsed.sessionId);
  if (!s || s.userId !== userId || s.nonceHash !== nonceHash || s.placement !== placement) fail('AD_GATE_INVALID', 403, jobType);
  if (s.gateConsumedAt) fail('AD_GATE_USED', 409, jobType);
  if (s.status !== 'completed' || !s.completedAt) fail('AD_GATE_NOT_VERIFIED', 403, jobType);
  fail('AD_GATE_EXPIRED', 410, jobType);
}

/** Give the ad view back when the job it unlocked was never created. */
export async function releaseAdGateToken(sessionId: string, jobId: string): Promise<void> {
  await getCreditStore().releaseAdGate(sessionId, jobId).catch(() => undefined);
}

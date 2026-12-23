/**
 * Rewarded-ad flow.
 *
 *   POST /credits/ads/start     -> server-issued session id + one-time nonce
 *   (client shows the ad with the provider SDK)
 *   POST /credits/ads/complete  -> {sessionId, nonce, payload}; provider verifies
 *   GET  /credits/ads/callback/admob  (AdMob SSV, Google -> server)
 *
 * Anti-abuse, in order: per-user rate limit (route), per-day start cap,
 * open-session cap, daily reward cap, nonce stored only as a SHA-256 hash,
 * single-use claim (atomic started -> verifying), session expiry, minimum
 * watch time, provider verification, provider reference single use, and the
 * payout itself is idempotent per session (`ad:<sessionId>`).
 *
 * Ad gate (mandatory video ad, policy.ts): a session started with placement
 * `gate:<jobType>` pays no credits and skips the reward caps; once verified it
 * unlocks exactly one job of that type (adGate.ts), using `<sessionId>.<nonce>`
 * as the one-time token. Start caps, open-session caps, nonce, expiry, minimum
 * watch time and provider verification all still apply.
 */

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { AppError } from '../../types/errors';
import logger from '../../utils/logger';
import { dayKey, getMonetizationConfig } from '../config';
import { creditLedger } from '../CreditLedger';
import { getCreditStore } from '../store';
import type { AdSession } from '../store/types';
import { AdMobSsvProvider, parseSsvQuery } from './admobSsv';
import { AdSenseH5Provider, AdiveryProvider, DevMockAdProvider, TapsellProvider, YektanetProvider } from './providers';
import type { AdProviderPublicInfo, RewardedAdProvider } from './types';
import { isAdGatePlacement, jobTypeForGatePlacement, requiresAdGate } from '../policy';

export const hashNonce = (nonce: string): string => createHash('sha256').update(nonce, 'utf8').digest('hex');

export class AdRewardError extends AppError {
  constructor(code: string, message: string, status: number, details?: Record<string, unknown>) {
    super(code, message, status, details);
    this.name = 'AdRewardError';
    (this as { publicDetails?: boolean }).publicDetails = true;
  }
}

export interface StartResult {
  sessionId: string;
  nonce: string;
  provider: string;
  expiresAt: string;
  minWatchSeconds: number;
  reward: number;
  /** AdMob: pass as ServerSideVerificationOptions.customData. */
  customData: string;
  clientConfig?: Record<string, unknown>;
}

export interface CompleteResult {
  sessionId: string;
  status: 'completed';
  credited: number;
  balance: number;
  /** Ad-gate sessions only: the one-time token that unlocks one job (send it as `adGateToken`). */
  adGateToken?: string;
}

/** Start of the user's current day in the configured zone (approximate to the minute is fine for caps). */
function startOfDay(now: Date, timeZone: string): Date {
  const today = dayKey(now, timeZone);
  // Walk back hour by hour until the day key changes; at most 24 steps.
  let t = now.getTime();
  for (let i = 0; i < 25; i += 1) {
    const prev = new Date(t - 3600_000);
    if (dayKey(prev, timeZone) !== today) {
      // refine to the minute
      let lo = prev.getTime();
      let hi = t;
      while (hi - lo > 60_000) {
        const mid = Math.floor((lo + hi) / 2);
        if (dayKey(new Date(mid), timeZone) === today) hi = mid;
        else lo = mid;
      }
      return new Date(hi);
    }
    t = prev.getTime();
  }
  return new Date(now.getTime() - 24 * 3600_000);
}

export class AdRewardService {
  private providers = new Map<string, RewardedAdProvider>();

  constructor(providers?: RewardedAdProvider[]) {
    const list = providers ?? [
      new DevMockAdProvider(),
      new AdSenseH5Provider(),
      new AdMobSsvProvider(),
      new TapsellProvider(),
      new AdiveryProvider(),
      new YektanetProvider(),
    ];
    for (const p of list) this.providers.set(p.id, p);
  }

  getProvider(id: string): RewardedAdProvider | undefined {
    return this.providers.get(id);
  }

  listProviders(): AdProviderPublicInfo[] {
    return [...this.providers.values()].map((p) => p.info());
  }

  /** Reward and daily cap of one provider (per-provider limits tighten the global ones). */
  limitsFor(providerId: string): { reward: number; dailyCap: number } {
    const cfg = getMonetizationConfig();
    const own = cfg.ads.providerLimits[providerId] || {};
    return {
      reward: Math.min(own.reward ?? cfg.ads.rewardCredits, cfg.ads.rewardCredits),
      dailyCap: Math.min(own.dailyCap ?? cfg.ads.dailyCapPerUser, cfg.ads.dailyCapPerUser),
    };
  }

  private assertNotPaused(): void {
    if (getMonetizationConfig().ads.paused) {
      throw new AdRewardError('AD_REWARDS_PAUSED', 'Rewarded ads are paused right now.', 503);
    }
  }

  private async providerPaidToday(userId: string, providerId: string, now: Date): Promise<number> {
    const cfg = getMonetizationConfig();
    return getCreditStore().countCompletedAdSessionsSince(userId, providerId, startOfDay(now, cfg.dayTimeZone));
  }

  async start(userId: string, providerId: string, placement = 'earn_credits', now = new Date()): Promise<StartResult> {
    const cfg = getMonetizationConfig();
    this.assertNotPaused();
    const provider = this.providers.get(providerId);
    if (!provider || !provider.isEnabled()) {
      throw new AdRewardError('AD_PROVIDER_UNAVAILABLE', `Ad provider "${providerId}" is not available`, 400);
    }
    const store = getCreditStore();
    const cleanPlacement = String(placement).slice(0, 40) || 'earn_credits';
    const gate = isAdGatePlacement(cleanPlacement);
    if (gate && !requiresAdGate(jobTypeForGatePlacement(cleanPlacement) || '')) {
      throw new AdRewardError('AD_GATE_INVALID_PLACEMENT', 'Unknown ad-gate placement.', 400);
    }
    const acc = await store.getAccount(userId);
    const today = dayKey(now, cfg.dayTimeZone);
    const watchedToday = acc.adDay === today ? acc.adCount : 0;
    // Reward caps only limit paid views; the mandatory video ad pays nothing.
    if (!gate && watchedToday >= cfg.ads.dailyCapPerUser) {
      throw new AdRewardError('AD_DAILY_CAP', 'Daily rewarded-ad limit reached. Come back tomorrow.', 429, {
        dailyCap: cfg.ads.dailyCapPerUser,
      });
    }
    const limits = this.limitsFor(provider.id);
    if (!gate && (await this.providerPaidToday(userId, provider.id, now)) >= limits.dailyCap) {
      throw new AdRewardError('AD_DAILY_CAP', 'Daily limit for this ad network reached. Come back tomorrow.', 429, {
        dailyCap: limits.dailyCap,
        provider: provider.id,
      });
    }
    const startedToday = await store.countAdSessionsSince(userId, startOfDay(now, cfg.dayTimeZone));
    if (startedToday >= cfg.ads.maxStartsPerDay) {
      throw new AdRewardError('AD_START_CAP', 'Too many ad sessions today.', 429);
    }
    if ((await store.countOpenAdSessions(userId, now)) >= cfg.ads.maxOpenSessions) {
      throw new AdRewardError('AD_SESSION_OPEN', 'Finish the ad you already started first.', 429);
    }

    const sessionId = randomUUID();
    const nonce = randomBytes(32).toString('base64url');
    const session: AdSession = {
      id: sessionId,
      userId,
      provider: provider.id,
      placement: cleanPlacement,
      nonceHash: hashNonce(nonce),
      status: 'started',
      startedAt: now,
      expiresAt: new Date(now.getTime() + cfg.ads.sessionTtlSeconds * 1000),
      reward: gate ? 0 : limits.reward,
    };
    await store.createAdSession(session);
    return {
      sessionId,
      nonce,
      provider: provider.id,
      expiresAt: session.expiresAt.toISOString(),
      minWatchSeconds: cfg.ads.minWatchSeconds,
      reward: session.reward,
      customData: `${sessionId}.${nonce}`,
      clientConfig: provider.info().clientConfig,
    };
  }

  /** Client-side completion (dev-mock, AdSense H5, Tapsell). */
  async complete(
    userId: string,
    sessionId: string,
    nonce: string,
    payload: Record<string, unknown>,
    now = new Date(),
  ): Promise<CompleteResult> {
    const existing = await getCreditStore().getAdSession(sessionId);
    if (!existing || existing.userId !== userId) throw new AdRewardError('AD_SESSION_NOT_FOUND', 'Ad session not found', 404);
    const provider = this.providers.get(existing.provider);
    if (!provider || !provider.clientCompletes) {
      throw new AdRewardError('AD_SERVER_CALLBACK_ONLY', 'This ad is confirmed by the ad network, not the app.', 400);
    }
    return this.finish(existing, nonce, provider, payload, now, userId);
  }

  /** AdMob SSV callback (Google -> server). */
  async completeFromAdmobCallback(rawQuery: string, now = new Date()): Promise<CompleteResult> {
    const parsed = parseSsvQuery(rawQuery);
    if (!parsed) throw new AdRewardError('AD_CALLBACK_INVALID', 'Malformed callback', 400);
    const custom = parsed.params.get('custom_data') || '';
    const dot = custom.indexOf('.');
    if (dot <= 0) throw new AdRewardError('AD_CALLBACK_INVALID', 'Missing session reference', 400);
    const sessionId = custom.slice(0, dot);
    const nonce = custom.slice(dot + 1);
    const session = await getCreditStore().getAdSession(sessionId);
    const provider = this.providers.get('admob');
    if (!session || session.provider !== 'admob' || !provider) {
      throw new AdRewardError('AD_SESSION_NOT_FOUND', 'Ad session not found', 404);
    }
    return this.finish(session, nonce, provider, { rawQuery }, now, undefined);
  }

  private async finish(
    existing: AdSession,
    nonce: string,
    provider: RewardedAdProvider,
    payload: Record<string, unknown>,
    now: Date,
    userId: string | undefined,
  ): Promise<CompleteResult> {
    const cfg = getMonetizationConfig();
    const store = getCreditStore();
    this.assertNotPaused();
    if (existing.status !== 'started') {
      throw new AdRewardError('AD_NONCE_USED', 'This ad session was already used.', 409);
    }
    const expected = Buffer.from(existing.nonceHash, 'hex');
    const given = Buffer.from(hashNonce(String(nonce || '')), 'hex');
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new AdRewardError('AD_NONCE_INVALID', 'Invalid ad session token.', 403);
    }
    if (existing.expiresAt.getTime() <= now.getTime()) {
      await store.finishAdSession(existing.id, { status: 'expired' });
      throw new AdRewardError('AD_SESSION_EXPIRED', 'This ad session expired. Start a new one.', 410);
    }
    const watchedMs = now.getTime() - existing.startedAt.getTime();
    if (watchedMs < cfg.ads.minWatchSeconds * 1000) {
      // Not burned: an honest client can still complete after the minimum.
      throw new AdRewardError('AD_TOO_EARLY', 'The ad has not run long enough yet.', 425, {
        retryAfterSeconds: Math.ceil((cfg.ads.minWatchSeconds * 1000 - watchedMs) / 1000),
      });
    }

    const claimed = await store.claimAdSession(existing.id, existing.nonceHash, now, userId);
    if (!claimed) throw new AdRewardError('AD_NONCE_USED', 'This ad session was already used.', 409);

    const reject = async (reason: string, code = 'AD_NOT_VERIFIED', status = 402): Promise<never> => {
      await store.finishAdSession(claimed.id, { status: 'rejected', failureReason: reason, completedAt: now });
      logger.warn(`[Ads] Session ${claimed.id} (${claimed.provider}) rejected: ${reason}`);
      throw new AdRewardError(code, 'The ad view could not be verified.', status, { reason });
    };

    const gate = isAdGatePlacement(claimed.placement);
    // Per-provider cap (the global cap below is enforced atomically at payout).
    if (!gate && (await this.providerPaidToday(claimed.userId, provider.id, now)) >= this.limitsFor(provider.id).dailyCap) {
      return reject('provider_daily_cap', 'AD_DAILY_CAP', 429);
    }

    const verdict = await provider.verify(claimed, payload);
    if (!verdict.ok) return reject(verdict.reason || 'not_verified');
    if (verdict.providerRef) {
      const reserved = await store.reserveProviderRef(claimed.id, provider.id, verdict.providerRef);
      if (!reserved) return reject('provider_ref_replayed', 'AD_REPLAYED', 409);
    }

    if (gate) {
      // Mandatory video ad: verified, pays nothing, unlocks one job (adGate.ts).
      await store.finishAdSession(claimed.id, { status: 'completed', completedAt: now });
      const balance = (await store.getAccount(claimed.userId)).balance;
      return { sessionId: claimed.id, status: 'completed', credited: 0, balance, adGateToken: `${claimed.id}.${nonce}` };
    }

    // Apply today's free grant first so an ad reward never eats into it.
    await creditLedger.applyDailyGrant(claimed.userId, now);
    const res = await store.credit(
      claimed.userId,
      claimed.reward,
      { type: 'ad_reward', idempotencyKey: `ad:${claimed.id}`, adSessionId: claimed.id, provider: provider.id },
      { adCap: { day: dayKey(now, cfg.dayTimeZone), cap: cfg.ads.dailyCapPerUser } },
    );
    if (!res.ok && res.reason === 'daily_cap') return reject('daily_cap', 'AD_DAILY_CAP', 429);
    if (!res.ok && res.reason !== 'duplicate') return reject(res.reason);
    const tx = res.ok ? res.tx : (res as { tx: { id: string } }).tx;
    await store.finishAdSession(claimed.id, { status: 'completed', completedAt: now, txId: tx.id });
    const balance = (await store.getAccount(claimed.userId)).balance;
    return { sessionId: claimed.id, status: 'completed', credited: res.ok ? claimed.reward : 0, balance };
  }

  async getSession(userId: string, sessionId: string): Promise<Omit<AdSession, 'nonceHash'> | null> {
    const s = await getCreditStore().getAdSession(sessionId);
    if (!s || s.userId !== userId) return null;
    const { nonceHash: _n, ...rest } = s;
    return rest;
  }

  async listSessions(userId: string, limit = 20): Promise<Array<Omit<AdSession, 'nonceHash'>>> {
    const list = await getCreditStore().listAdSessions(userId, Math.min(Math.max(limit, 1), 100));
    return list.map(({ nonceHash: _n, ...rest }) => rest);
  }
}

export const adRewardService = new AdRewardService();

/**
 * Monetization configuration (credits, rewarded ads, plans, payments).
 *
 * Read from the environment on every call (cheap) so tests and operators can
 * flip flags without a restart of the module graph. Every switch that could
 * block current testers defaults to OFF:
 *
 *   CREDITS_ENFORCEMENT_ENABLED=false  jobs are not charged (ledger still works)
 *   PLUS_GATING_ENABLED=false          website/game/3D builders stay open to all
 *
 * See docs/MONETIZATION.md for the full list and what the owner must set up.
 */

import { JobType } from '../types';
import { Feature, featureForJobType } from './policy';

export type PlanId = 'free' | 'plus';
// The gating policy itself (what is Plus-only, what is ad-gated) lives in policy.ts.
export type { Feature };
export { featureForJobType };

const bool = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
};

const int = (value: string | undefined, fallback: number, min = 0): number => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
};

/** Default credit price of each job type. Free text/image work stays cheap. */
export const DEFAULT_JOB_COSTS: Record<string, number> = {
  [JobType.TEXT_GENERATION]: 1,
  [JobType.IMAGE_GENERATION]: 2,
  [JobType.TEXT_TO_SPEECH]: 1,
  [JobType.AUDIO_GENERATION]: 3,
  // 3D character (Plus). Placeholder price: needs Sina's decision (see plusCatalog.ts).
  [JobType.CHARACTER_GENERATION]: 8,
  [JobType.ANIMATION_GENERATION]: 5,
  [JobType.VIDEO_GENERATION]: 10,
  [JobType.ASSET_3D_GENERATION]: 5,
  [JobType.GAME_CREATION]: 8,
  [JobType.GAME_BUILD]: 10,
  // Prompt-based iteration of a Godot game: a full engine rebuild, but no model call.
  [JobType.GAME_EDIT]: 5,
  [JobType.GAME_3D_PREVIEW]: 10,
  [JobType.GAME_3D_BUILD]: 10,
  [JobType.WEBSITE_BUILD]: 10,
};

export const PLAN_FEATURES: Record<PlanId, Feature[]> = {
  free: [],
  // Plus-locked features are policy.ts PLUS_LOCKED_FEATURES (website, game, 3D character, APK export);
  // asset_3d is listed for old clients but is free with credits now (hasEntitlement says true to all).
  plus: ['website_build', 'game_build', 'asset_3d', 'character_3d', 'apk_export'],
};

export interface MonetizationConfig {
  isProduction: boolean;
  creditsEnforced: boolean;
  plusGatingEnabled: boolean;
  /** Free credits granted once per day (lazily, on the first balance read/spend). */
  dailyFreeCredits: number;
  /** The daily grant never lifts the balance above this cap. */
  freeBalanceCap: number;
  /** IANA zone whose calendar day the daily grant and ad caps follow. */
  dayTimeZone: string;
  jobCosts: Record<string, number>;
  ads: {
    rewardCredits: number;
    dailyCapPerUser: number;
    maxStartsPerDay: number;
    maxOpenSessions: number;
    minWatchSeconds: number;
    sessionTtlSeconds: number;
    /** Requests per minute per user on the ad endpoints. */
    rateLimitPerMinute: number;
    devMockEnabled: boolean;
    /** Ops kill switch: no new ad sessions and no payouts while true. */
    paused: boolean;
    /** Per-provider reward / daily cap (tighter defaults for client-attested networks). */
    providerLimits: Record<string, { reward?: number; dailyCap?: number }>;
    adsenseH5: { enabled: boolean; clientId: string; testMode: boolean };
    admob: { enabled: boolean; adUnitIds: string[]; useTestKeys: boolean };
    tapsell: { enabled: boolean; verifyUrl: string; timeoutMs: number; appKey: string; zoneId: string };
    yektanet: { enabled: boolean };
    adivery: { enabled: boolean; appId: string; placementId: string };
  };
  /**
   * Mandatory rewarded ad before each ad-gated job (video). Applies when the
   * Plus gating is on, unless VIDEO_AD_GATE_ENABLED says otherwise.
   */
  adGate: { enabled: boolean; exemptPlus: boolean; ttlSeconds: number };
  /** Temporary access to one Plus builder, bought with (ad-earned) credits. */
  featurePass: { enabled: boolean; costCredits: number; hours: number };
  payments: {
    zarinpal: { merchantId: string; sandbox: boolean; callbackUrl: string; returnUrl: string; timeoutMs: number };
    stripe: { secretKey: string; webhookSecret: string; pricePlusMonthly: string; successUrl: string; cancelUrl: string };
    /** Development-only fake gateway for testing the Plus flow end to end. Never in production. */
    mock: { enabled: boolean };
  };
}

/**
 * Per-provider limits. Client-attested networks (only the browser says the ad
 * was watched) get a small reward and a tight daily cap by default, because a
 * determined user can fake their completion event.
 */
export const DEFAULT_PROVIDER_LIMITS: Record<string, { reward?: number; dailyCap?: number }> = {
  'adsense-h5': { reward: 2, dailyCap: 3 },
};

function parseProviderLimits(raw: string | undefined): Record<string, { reward?: number; dailyCap?: number }> {
  const out: Record<string, { reward?: number; dailyCap?: number }> = {};
  for (const [k, v] of Object.entries(DEFAULT_PROVIDER_LIMITS)) out[k] = { ...v };
  if (!raw) return out;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [id, value] of Object.entries(parsed)) {
      if (!/^[a-z0-9-]{2,40}$/.test(id) || !value || typeof value !== 'object') continue;
      const v = value as Record<string, unknown>;
      const entry: { reward?: number; dailyCap?: number } = { ...(out[id] || {}) };
      const reward = Number(v.reward);
      const cap = Number(v.dailyCap);
      if (Number.isInteger(reward) && reward >= 1 && reward <= 1000) entry.reward = reward;
      if (Number.isInteger(cap) && cap >= 0 && cap <= 1000) entry.dailyCap = cap;
      out[id] = entry;
    }
  } catch {
    // Malformed overrides are ignored; defaults stay in force.
  }
  return out;
}

function parseJobCosts(raw: string | undefined): Record<string, number> {
  const costs = { ...DEFAULT_JOB_COSTS };
  if (!raw) return costs;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      const n = Number(value);
      if (Number.isInteger(n) && n >= 0 && n <= 10_000) costs[key] = n;
    }
  } catch {
    // Ignore malformed overrides; defaults stay in force.
  }
  return costs;
}

/**
 * Plus gating (owner rule 2026-12-25: website builder, game builder and 3D
 * character unlock ONLY with a paid Plus plan).
 *
 *  - production (NODE_ENV=production): always ON. PLUS_GATING_ENABLED=false is
 *    ignored there, so a forgotten tester flag can never hand the Plus builders
 *    out for free on the live server. The only way to open them again for a
 *    closed beta is the deliberately named PLUS_BETA_OPEN_ACCESS=true.
 *  - development / test: PLUS_GATING_ENABLED (default false), as before.
 */
export function resolvePlusGating(env: NodeJS.ProcessEnv, isProduction: boolean): boolean {
  if (isProduction) return !bool(env.PLUS_BETA_OPEN_ACCESS, false);
  return bool(env.PLUS_GATING_ENABLED, false);
}

export function getMonetizationConfig(env: NodeJS.ProcessEnv = process.env): MonetizationConfig {
  const isProduction = (env.NODE_ENV || 'development') === 'production';
  const plusGatingEnabled = resolvePlusGating(env, isProduction);
  return {
    isProduction,
    creditsEnforced: bool(env.CREDITS_ENFORCEMENT_ENABLED, false),
    plusGatingEnabled,
    dailyFreeCredits: int(env.CREDITS_DAILY_FREE, 20),
    freeBalanceCap: int(env.CREDITS_FREE_BALANCE_CAP, 100),
    dayTimeZone: env.CREDITS_DAY_TIMEZONE || 'Asia/Tehran',
    jobCosts: parseJobCosts(env.CREDIT_COSTS_JSON),
    ads: {
      rewardCredits: int(env.ADS_REWARD_CREDITS, 5, 1),
      dailyCapPerUser: int(env.ADS_DAILY_CAP_PER_USER, 10),
      maxStartsPerDay: int(env.ADS_MAX_STARTS_PER_DAY, 30),
      maxOpenSessions: int(env.ADS_MAX_OPEN_SESSIONS, 2, 1),
      minWatchSeconds: int(env.ADS_MIN_WATCH_SECONDS, 15),
      sessionTtlSeconds: int(env.ADS_SESSION_TTL_SECONDS, 15 * 60, 60),
      rateLimitPerMinute: int(env.ADS_RATE_LIMIT_PER_MINUTE, 20, 1),
      // Never available in production, whatever the flag says.
      devMockEnabled: !isProduction && bool(env.ADS_DEV_MOCK_ENABLED, true),
      paused: bool(env.ADS_REWARDS_PAUSED, false),
      providerLimits: parseProviderLimits(env.ADS_PROVIDER_LIMITS_JSON),
      adsenseH5: {
        enabled: bool(env.ADSENSE_H5_ENABLED, false) && Boolean(env.ADSENSE_CLIENT_ID),
        clientId: env.ADSENSE_CLIENT_ID || '',
        testMode: bool(env.ADSENSE_H5_TEST_MODE, !isProduction),
      },
      admob: {
        enabled: bool(env.ADMOB_SSV_ENABLED, false),
        adUnitIds: (env.ADMOB_AD_UNIT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean),
        useTestKeys: bool(env.ADMOB_SSV_TEST_KEYS, false),
      },
      tapsell: {
        enabled: bool(env.TAPSELL_S2S_ENABLED, false),
        // Documented endpoint (legacy SDK "S2S Verification" page). Overridable.
        verifyUrl: env.TAPSELL_VERIFY_URL || 'http://api.tapsell.ir/v2/suggestions/validate-suggestion',
        timeoutMs: int(env.TAPSELL_VERIFY_TIMEOUT_MS, 8000, 500),
        // Client-side ids the app's Tapsell SDK needs (not secrets).
        appKey: env.TAPSELL_APP_KEY || '',
        zoneId: env.TAPSELL_REWARDED_ZONE_ID || '',
      },
      yektanet: { enabled: false },
      adivery: {
        enabled: bool(env.ADIVERY_ENABLED, false) && Boolean(env.ADIVERY_APP_ID),
        appId: env.ADIVERY_APP_ID || '',
        placementId: env.ADIVERY_REWARDED_PLACEMENT_ID || '',
      },
    },
    adGate: {
      // Follows the explicit PLUS_GATING_ENABLED value (not the production default below):
      // with no ad network live in production a forced video ad would block every video.
      enabled: bool(env.VIDEO_AD_GATE_ENABLED, bool(env.PLUS_GATING_ENABLED, false)),
      exemptPlus: bool(env.VIDEO_AD_GATE_EXEMPT_PLUS, true),
      // How long a verified ad view may wait before it unlocks a job.
      ttlSeconds: int(env.AD_GATE_TOKEN_TTL_SECONDS, 10 * 60, 30),
    },
    featurePass: {
      // Off by default since 2026-12-23: website/game/3D character are Plus-only
      // (owner rule), so credits no longer buy temporary access to them.
      enabled: bool(env.FEATURE_PASS_ENABLED, false),
      costCredits: int(env.FEATURE_PASS_COST_CREDITS, 30, 1),
      hours: int(env.FEATURE_PASS_HOURS, 24, 1),
    },
    payments: {
      zarinpal: {
        merchantId: env.ZARINPAL_MERCHANT_ID || '',
        sandbox: bool(env.ZARINPAL_SANDBOX, true),
        callbackUrl: env.ZARINPAL_CALLBACK_URL || '',
        // Plus monthly price in Rial (IRR). 0 = not priced yet (checkout stays closed).
        // Where the browser lands after the callback (the web /plus page).
        returnUrl: env.ZARINPAL_RETURN_URL || '/plus',
        timeoutMs: int(env.ZARINPAL_TIMEOUT_MS, 10000, 1000),
      },
      stripe: {
        secretKey: env.STRIPE_SECRET_KEY || '',
        webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
        pricePlusMonthly: env.STRIPE_PRICE_PLUS_MONTHLY || '',
        successUrl: env.STRIPE_SUCCESS_URL || '',
        cancelUrl: env.STRIPE_CANCEL_URL || '',
      },
      mock: { enabled: !isProduction && bool(env.PAYMENTS_MOCK_ENABLED, false) },
    },
  };
}

/** Calendar day (YYYY-MM-DD) of `date` in the configured zone. */
export function dayKey(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

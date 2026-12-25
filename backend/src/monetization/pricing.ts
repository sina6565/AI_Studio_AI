/**
 * SINA Plus plans: the single source of truth for plan prices, monthly quotas,
 * the Plus-only features and the New Year promo. The web and mobile pricing
 * tables, checkout amounts and quota enforcement all read from here.
 *
 * Prices are integers in minor units: USD in cents, Iranian prices in toman
 * (toman has no smaller unit). A gateway that wants rial gets toman x 10
 * (`tomanToRial`). Quotas are per billing month and reset every month for
 * every plan (the quarterly and yearly plans get their quota each month).
 *
 * Owner-decided (Niloufar for Sina, 2026-12-20): plan prices, the build and
 * export quotas, the 3D character quota and the New Year promo.
 * Hark's proposal, editable: the media quotas (images, music/SFX, TTS minutes,
 * 3D assets, video storyboards). Real video rendering needs a GPU and is not
 * part of any plan yet.
 *
 * Operators can override any plan without a code change:
 *   PLUS_PLANS_JSON='{"plus_monthly":{"quotas":{"images":120}}}'
 * Promo window (ISO 8601, start inclusive, end exclusive):
 *   PLUS_PROMO_ENABLED=true  PLUS_PROMO_PERCENT=50
 *   PLUS_PROMO_START=2026-12-20T00:00:00+03:30  PLUS_PROMO_END=2027-04-03T00:00:00+03:30
 */

import { getMonetizationConfig } from './config';
import { PLUS_ONLY_FEATURES } from './policy';

export type PlusPlanId = 'plus_monthly' | 'plus_quarterly' | 'plus_yearly';
export const PLUS_PLAN_IDS: PlusPlanId[] = ['plus_monthly', 'plus_quarterly', 'plus_yearly'];

export const QUOTA_METRICS = [
  'websites',
  'games',
  'website_exports',
  'game_exports',
  'apk_exports',
  'characters_3d',
  'images',
  'music',
  'tts_minutes',
  'assets_3d',
  'storyboards',
] as const;
export type QuotaMetric = (typeof QUOTA_METRICS)[number];
export type Quotas = Record<QuotaMetric, number>;

/** Media quotas are Hark's proposal (owner said "complete the rest"); the rest are owner-decided. */
export const PROPOSED_METRICS: QuotaMetric[] = ['images', 'music', 'tts_minutes', 'assets_3d', 'storyboards'];

/** Plus-only features listed on pricing (badge "Plus" in web + mobile). Defined in policy.ts. */
export { PLUS_ONLY_FEATURES } from './policy';

export type Currency = 'USD' | 'IRT';

export interface PlanDefinition {
  id: PlusPlanId;
  /** Billing period length in months. */
  months: number;
  /** USD cents. */
  priceUsdCents: number;
  /** Toman (whole). */
  priceToman: number;
  /** Per billing month. */
  quotas: Quotas;
}

const DEFAULT_PLANS: Record<PlusPlanId, PlanDefinition> = {
  plus_monthly: {
    id: 'plus_monthly',
    months: 1,
    priceUsdCents: 2_000,
    priceToman: 1_500_000,
    quotas: { websites: 2, games: 1, website_exports: 1, game_exports: 1, apk_exports: 1, characters_3d: 1, images: 100, music: 30, tts_minutes: 60, assets_3d: 10, storyboards: 5 },
  },
  plus_quarterly: {
    id: 'plus_quarterly',
    months: 3,
    priceUsdCents: 5_000,
    priceToman: 3_500_000,
    quotas: { websites: 5, games: 3, website_exports: 2, game_exports: 2, apk_exports: 2, characters_3d: 3, images: 300, music: 90, tts_minutes: 180, assets_3d: 30, storyboards: 15 },
  },
  plus_yearly: {
    id: 'plus_yearly',
    months: 12,
    priceUsdCents: 10_000,
    priceToman: 7_000_000,
    quotas: { websites: 10, games: 5, website_exports: 5, game_exports: 5, apk_exports: 5, characters_3d: 5, images: 1000, music: 300, tts_minutes: 600, assets_3d: 100, storyboards: 50 },
  },
};

export const DEFAULT_PROMO = {
  percent: 50,
  /** 00:00 Tehran on 2026-12-20. */
  start: '2026-12-20T00:00:00+03:30',
  /** Exclusive: the promo covers all of 2 April 2027 (Tehran), i.e. New Year and Nowruz. */
  end: '2027-04-03T00:00:00+03:30',
};

export interface PromoConfig {
  enabled: boolean;
  percent: number;
  start: Date;
  end: Date;
}

const isPlanId = (v: unknown): v is PlusPlanId => typeof v === 'string' && (PLUS_PLAN_IDS as string[]).includes(v);
const nonNegInt = (v: unknown, max: number): number | undefined => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : undefined;
};

export function getPlans(env: NodeJS.ProcessEnv = process.env): Record<PlusPlanId, PlanDefinition> {
  const out = JSON.parse(JSON.stringify(DEFAULT_PLANS)) as Record<PlusPlanId, PlanDefinition>;
  const raw = env.PLUS_PLANS_JSON;
  if (!raw) return out;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [id, value] of Object.entries(parsed)) {
      if (!isPlanId(id) || !value || typeof value !== 'object') continue;
      const v = value as Record<string, unknown>;
      const usd = nonNegInt(v.priceUsdCents, 10_000_000);
      const toman = nonNegInt(v.priceToman, 10_000_000_000);
      if (usd !== undefined && usd > 0) out[id].priceUsdCents = usd;
      if (toman !== undefined && toman > 0) out[id].priceToman = toman;
      const q = v.quotas;
      if (q && typeof q === 'object' && !Array.isArray(q)) {
        for (const metric of QUOTA_METRICS) {
          const n = nonNegInt((q as Record<string, unknown>)[metric], 1_000_000);
          if (n !== undefined) out[id].quotas[metric] = n;
        }
      }
    }
  } catch {
    // Malformed override: the defaults stay in force.
  }
  return out;
}

export function getPlan(id: string, env: NodeJS.ProcessEnv = process.env): PlanDefinition | undefined {
  return isPlanId(id) ? getPlans(env)[id] : undefined;
}

const parseDate = (v: string | undefined, fallback: string): Date => {
  const d = new Date(v && v.trim() ? v.trim() : fallback);
  return Number.isFinite(d.getTime()) ? d : new Date(fallback);
};

export function getPromoConfig(env: NodeJS.ProcessEnv = process.env): PromoConfig {
  const enabledRaw = (env.PLUS_PROMO_ENABLED ?? '').trim().toLowerCase();
  const enabled = enabledRaw === '' ? true : ['1', 'true', 'yes', 'on'].includes(enabledRaw);
  const pct = nonNegInt(env.PLUS_PROMO_PERCENT, 90);
  return {
    enabled,
    percent: pct !== undefined && pct > 0 ? pct : DEFAULT_PROMO.percent,
    start: parseDate(env.PLUS_PROMO_START, DEFAULT_PROMO.start),
    end: parseDate(env.PLUS_PROMO_END, DEFAULT_PROMO.end),
  };
}

/** The promo applies at `now` (always pass the injected clock, never a literal date). */
export function promoActive(now: Date, env: NodeJS.ProcessEnv = process.env): boolean {
  const p = getPromoConfig(env);
  const t = now.getTime();
  return p.enabled && t >= p.start.getTime() && t < p.end.getTime();
}

export const currencyForLocale = (locale: string | undefined): Currency =>
  /^fa\b/i.test(String(locale || '').trim()) ? 'IRT' : 'USD';

/**
 * Pricing region, chosen by the visitor (owner, 2026-12-23): "iran" = toman via
 * Zarinpal, "international" = USD via card (Stripe). The UI language only picks
 * the default; every visitor can switch.
 */
export type PricingRegion = 'iran' | 'international';
export const currencyForRegion = (region: PricingRegion): Currency => (region === 'iran' ? 'IRT' : 'USD');
export const regionForCurrency = (currency: Currency): PricingRegion => (currency === 'IRT' ? 'iran' : 'international');

/** `region=iran|international` (also `intl`) or `currency=IRT|USD` (also `IRR`/`toman`); null when neither is given or valid. */
export function parseCurrencyChoice(region: unknown, currency: unknown): Currency | null {
  const r = typeof region === 'string' ? region.trim().toLowerCase() : '';
  if (r === 'iran' || r === 'ir') return 'IRT';
  if (r === 'international' || r === 'intl') return 'USD';
  const c = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  if (c === 'IRT' || c === 'IRR' || c === 'TOMAN') return 'IRT';
  if (c === 'USD') return 'USD';
  return null;
}

export const tomanToRial = (toman: number): number => toman * 10;

export interface PlanPrice {
  currency: Currency;
  /** Minor units: USD cents or toman. */
  amount: number;
  /** Price before the promo (same units). */
  original: number;
  discounted: boolean;
  /** Present only when a per-user (Telegram channel) discount was applied. */
  memberDiscountPercent?: number;
}

/** Server-side price of a plan at `now`. The client never chooses an amount. */
export function priceFor(
  planId: PlusPlanId,
  currency: Currency,
  now: Date,
  env: NodeJS.ProcessEnv = process.env,
  /** Per-user discount (Telegram channel members, telegram/discount.ts), 0-90. Computed on the server only. */
  memberDiscountPercent = 0,
): PlanPrice {
  const plan = getPlans(env)[planId];
  const original = currency === 'USD' ? plan.priceUsdCents : plan.priceToman;
  const promo = promoActive(now, env) ? getPromoConfig(env).percent : 0;
  const member = Number.isInteger(memberDiscountPercent) && memberDiscountPercent > 0 && memberDiscountPercent <= 90 ? memberDiscountPercent : 0;
  if (!member) {
    if (!promo) return { currency, amount: original, original, discounted: false };
    return { currency, amount: Math.round((original * (100 - promo)) / 100), original, discounted: true };
  }
  // Telegram discount: by default the larger of the two applies (they do not stack);
  // TELEGRAM_DISCOUNT_STACKS_WITH_PROMO=true multiplies them.
  const stacks = ['1', 'true', 'yes', 'on'].includes(String(env.TELEGRAM_DISCOUNT_STACKS_WITH_PROMO || '').trim().toLowerCase());
  const factor = stacks ? ((100 - promo) / 100) * ((100 - member) / 100) : (100 - Math.max(promo, member)) / 100;
  return { currency, amount: Math.round(original * factor), original, discounted: true, memberDiscountPercent: member };
}

export interface PricingView {
  currency: Currency;
  region: PricingRegion;
  /** The free plan, shown beside the Plus plans: daily credits up to a balance cap. */
  free: { dailyCredits: number; balanceCap: number };
  promo: { active: boolean; percent: number; start: string; end: string; label: { fa: string; en: string } };
  plans: Array<{
    id: PlusPlanId;
    months: number;
    price: PlanPrice;
    prices: { USD: PlanPrice; IRT: PlanPrice };
    quotas: Quotas;
  }>;
  plusOnly: readonly string[];
  proposedMetrics: QuotaMetric[];
  videoRender: 'needs_gpu';
}

/**
 * Public pricing. `currency` (from the visitor's region switch) wins over the
 * locale default; both currencies are always included under `prices`.
 */
export function pricingView(now: Date, locale?: string, env: NodeJS.ProcessEnv = process.env, currencyChoice?: Currency | null): PricingView {
  const currency = currencyChoice || currencyForLocale(locale);
  const mc = getMonetizationConfig(env);
  const promo = getPromoConfig(env);
  const plans = getPlans(env);
  return {
    currency,
    region: regionForCurrency(currency),
    free: { dailyCredits: mc.dailyFreeCredits, balanceCap: mc.freeBalanceCap },
    promo: {
      active: promoActive(now, env),
      percent: promo.percent,
      start: promo.start.toISOString(),
      end: promo.end.toISOString(),
      label: { fa: `تخفیف ${promo.percent.toLocaleString('fa-IR')}٪ سال نو`, en: `New Year ${promo.percent}% off` },
    },
    plans: PLUS_PLAN_IDS.map((id) => ({
      id,
      months: plans[id].months,
      price: priceFor(id, currency, now, env),
      prices: { USD: priceFor(id, 'USD', now, env), IRT: priceFor(id, 'IRT', now, env) },
      quotas: { ...plans[id].quotas },
    })),
    plusOnly: PLUS_ONLY_FEATURES,
    proposedMetrics: PROPOSED_METRICS,
    videoRender: 'needs_gpu',
  };
}

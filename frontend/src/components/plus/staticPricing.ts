/**
 * Bundled copy of the Plus plans for the browse-only campaign site (no backend):
 * the same prices, quotas and New Year promo as backend/src/monetization/pricing.ts
 * (PR #221 defaults). Keep the two in step when the owner changes a price.
 */
import type { PlanInfo, PlanPrice, PricingInfo, PlusPlanId, QuotaMetric } from '../../services/credits';
import { PLUS_ONLY_FEATURES } from './policy';

type Quotas = Record<QuotaMetric, number>;
interface StaticPlan { id: PlusPlanId; months: number; usdCents: number; toman: number; quotas: Quotas }

export const STATIC_PLANS: StaticPlan[] = [
  { id: 'plus_monthly', months: 1, usdCents: 2_000, toman: 1_500_000, quotas: { websites: 2, games: 1, website_exports: 1, game_exports: 1, apk_exports: 1, characters_3d: 1, images: 100, music: 30, tts_minutes: 60, assets_3d: 10, storyboards: 5 } },
  { id: 'plus_quarterly', months: 3, usdCents: 5_000, toman: 3_500_000, quotas: { websites: 5, games: 3, website_exports: 2, game_exports: 2, apk_exports: 2, characters_3d: 3, images: 300, music: 90, tts_minutes: 180, assets_3d: 30, storyboards: 15 } },
  { id: 'plus_yearly', months: 12, usdCents: 10_000, toman: 7_000_000, quotas: { websites: 10, games: 5, website_exports: 5, game_exports: 5, apk_exports: 5, characters_3d: 5, images: 1000, music: 300, tts_minutes: 600, assets_3d: 100, storyboards: 50 } },
];

/** 50% New Year / launch promo: from 20 Dec 2026 through 2 April 2027 (Tehran); end is exclusive. */
export const STATIC_PROMO = { percent: 50, start: '2026-12-20T00:00:00+03:30', end: '2027-04-03T00:00:00+03:30' };

export function staticPromoActive(now: Date = new Date()): boolean {
  const t = now.getTime();
  return t >= new Date(STATIC_PROMO.start).getTime() && t < new Date(STATIC_PROMO.end).getTime();
}

function price(currency: 'USD' | 'IRT', original: number, now: Date): PlanPrice {
  if (!staticPromoActive(now)) return { currency, amount: original, original, discounted: false };
  return { currency, amount: Math.round((original * (100 - STATIC_PROMO.percent)) / 100), original, discounted: true };
}

/** Free plan (backend/src/monetization/config.ts defaults CREDITS_DAILY_FREE, CREDITS_FREE_BALANCE_CAP). */
export const STATIC_FREE = { dailyCredits: 20, balanceCap: 100 };

/** `currency` (from the region switch) wins over the locale default. */
export function staticPricing(locale: string, now: Date = new Date(), currencyChoice?: 'USD' | 'IRT' | null): PricingInfo {
  const currency = currencyChoice || (/^fa\b/i.test(locale) ? 'IRT' : 'USD');
  const pct = STATIC_PROMO.percent;
  return {
    currency,
    region: currency === 'IRT' ? 'iran' : 'international',
    free: { ...STATIC_FREE },
    promo: {
      active: staticPromoActive(now),
      percent: pct,
      start: new Date(STATIC_PROMO.start).toISOString(),
      end: new Date(STATIC_PROMO.end).toISOString(),
      label: { fa: `تخفیف ${pct.toLocaleString('fa-IR')}٪ سال نو`, en: `New Year ${pct}% off` },
    },
    plans: STATIC_PLANS.map((p) => {
      const prices = { USD: price('USD', p.usdCents, now), IRT: price('IRT', p.toman, now) };
      return { id: p.id, months: p.months, price: prices[currency], prices, quotas: { ...p.quotas } };
    }),
    plusOnly: [...PLUS_ONLY_FEATURES],
    proposedMetrics: ['images', 'music', 'tts_minutes', 'assets_3d', 'storyboards'],
    videoRender: 'needs_gpu',
    gatingEnabled: true,
  };
}

/** Plans summary for the browse-only site: nothing can be bought until launch. */
export const STATIC_PLAN_INFO: PlanInfo = {
  plans: [
    { id: 'free', features: [], purchasable: false },
    { id: 'plus', features: [...PLUS_ONLY_FEATURES, 'apk_export'], purchasable: false },
  ],
  gatingEnabled: true,
  purchasesAvailable: false,
};

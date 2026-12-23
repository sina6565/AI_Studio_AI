import { describe, expect, it } from 'vitest';
import { STATIC_PLAN_INFO, staticPricing, staticPromoActive } from './staticPricing';

describe('bundled Plus pricing (browse-only site)', () => {
  const during = new Date('2026-12-21T10:00:00+03:30');
  it('applies the 50% promo through 2 April 2027 (Tehran)', () => {
    expect(staticPromoActive(during)).toBe(true);
    expect(staticPromoActive(new Date('2027-04-02T23:59:00+03:30'))).toBe(true);
    expect(staticPromoActive(new Date('2027-04-03T00:00:00+03:30'))).toBe(false);
  });
  it('prices match the server defaults (USD cents / toman)', () => {
    const en = staticPricing('en', during);
    expect(en.currency).toBe('USD');
    expect(en.plans.map((p) => [p.id, p.price.original, p.price.amount])).toEqual([
      ['plus_monthly', 2000, 1000], ['plus_quarterly', 5000, 2500], ['plus_yearly', 10000, 5000],
    ]);
    const fa = staticPricing('fa', during);
    expect(fa.currency).toBe('IRT');
    expect(fa.plans.map((p) => p.price.amount)).toEqual([750000, 1750000, 3500000]);
    expect(staticPricing('en', new Date('2027-05-01T00:00:00Z')).plans[0].price).toMatchObject({ amount: 2000, discounted: false });
  });
  it('lets the region switch pick the currency whatever the language (owner, 2026-12-23)', () => {
    const faIntl = staticPricing('fa', during, 'USD');
    expect(faIntl.currency).toBe('USD');
    expect(faIntl.region).toBe('international');
    expect(faIntl.plans.map((p) => p.price.amount)).toEqual([1000, 2500, 5000]);
    const enIran = staticPricing('en', during, 'IRT');
    expect(enIran.region).toBe('iran');
    expect(enIran.plans.map((p) => [p.price.original, p.price.amount])).toEqual([[1_500_000, 750_000], [3_500_000, 1_750_000], [7_000_000, 3_500_000]]);
    expect(enIran.free).toEqual({ dailyCredits: 20, balanceCap: 100 });
    // Nothing above $100.
    expect(Math.max(...staticPricing('en', new Date('Sat 2027-05-01 3:30 AM (UTC+03:30)')).plans.map((p) => p.prices.USD.original))).toBe(10000);
  });
  it('nothing is purchasable before launch', () => {
    expect(STATIC_PLAN_INFO.purchasesAvailable).toBe(false);
  });
});

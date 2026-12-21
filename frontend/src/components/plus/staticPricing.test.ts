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
      ['plus_monthly', 1000, 500], ['plus_quarterly', 2500, 1250], ['plus_yearly', 10000, 5000],
    ]);
    const fa = staticPricing('fa', during);
    expect(fa.currency).toBe('IRT');
    expect(fa.plans.map((p) => p.price.amount)).toEqual([750000, 1750000, 3500000]);
    expect(staticPricing('en', new Date('2027-05-01T00:00:00Z')).plans[0].price).toMatchObject({ amount: 1000, discounted: false });
  });
  it('nothing is purchasable before launch', () => {
    expect(STATIC_PLAN_INFO.purchasesAvailable).toBe(false);
  });
});

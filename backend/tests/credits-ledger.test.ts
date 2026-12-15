/**
 * Credits ledger: daily grant + cap, atomic spends, idempotency, refunds.
 * Runs against the in-memory store (same contract as MongoCreditStore; see
 * tests/credits-mongo.integration.test.ts for the Mongo run).
 */

import { CreditLedger, InsufficientCreditsError } from '../src/monetization/CreditLedger';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';
import { dayKey, getMonetizationConfig } from '../src/monetization/config';

const ENV_KEYS = ['CREDITS_DAILY_FREE', 'CREDITS_FREE_BALANCE_CAP', 'CREDIT_COSTS_JSON', 'CREDITS_DAY_TIMEZONE'];
const saved: Record<string, string | undefined> = {};

describe('CreditLedger', () => {
  let store: MemoryCreditStore;
  const ledger = new CreditLedger();
  const now = new Date('2026-12-10T08:00:00Z');

  beforeEach(() => {
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    process.env.CREDITS_DAILY_FREE = '20';
    process.env.CREDITS_FREE_BALANCE_CAP = '50';
    process.env.CREDITS_DAY_TIMEZONE = 'Asia/Tehran';
    delete process.env.CREDIT_COSTS_JSON;
    store = new MemoryCreditStore();
    setCreditStore(store);
  });
  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    setCreditStore(null);
  });

  it('grants the daily free credits once per day', async () => {
    expect(await ledger.applyDailyGrant('u1', now)).toBe(20);
    expect(await ledger.applyDailyGrant('u1', now)).toBe(0);
    const view = await ledger.getBalance('u1', now);
    expect(view.balance).toBe(20);
    expect(view.dailyGrant.grantedToday).toBe(20);
    // next day (Tehran calendar) grants again
    const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000);
    expect(await ledger.applyDailyGrant('u1', tomorrow)).toBe(20);
    expect((await store.getAccount('u1')).balance).toBe(40);
  });

  it('never lifts the balance above the free cap', async () => {
    const day = (d: number) => new Date(now.getTime() + d * 24 * 3600 * 1000);
    await ledger.applyDailyGrant('u1', day(0));
    await ledger.applyDailyGrant('u1', day(1));
    expect(await ledger.applyDailyGrant('u1', day(2))).toBe(10); // 40 -> 50 (cap)
    expect(await ledger.applyDailyGrant('u1', day(3))).toBe(0);
    expect((await store.getAccount('u1')).balance).toBe(50);
  });

  it('uses the configured zone for the day boundary', () => {
    // 21:00 UTC on 2026-12-10 is already 2026-12-11 in Tehran (UTC+3:30)
    expect(dayKey(new Date('2026-12-10T21:00:00Z'), 'Asia/Tehran')).toBe('2026-12-11');
    expect(dayKey(new Date('2026-12-10T21:00:00Z'), 'UTC')).toBe('2026-12-10');
  });

  it('prices jobs per type and accepts overrides', () => {
    expect(ledger.costOf('website_build')).toBe(10);
    process.env.CREDIT_COSTS_JSON = JSON.stringify({ website_build: 3, bogus: -5 });
    expect(ledger.costOf('website_build')).toBe(3);
    expect(getMonetizationConfig().jobCosts.bogus).toBeUndefined();
  });

  it('spends atomically: concurrent spends never overdraw', async () => {
    // 20 credits, website_build costs 10 -> exactly 2 of 10 parallel jobs pass
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => ledger.spendForJob('u1', `job-${i}`, 'website_build', now)),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(ok).toHaveLength(2);
    expect(failed).toHaveLength(8);
    for (const f of failed) {
      expect(f.reason).toBeInstanceOf(InsufficientCreditsError);
      expect(f.reason.statusCode).toBe(402);
    }
    const acc = await store.getAccount('u1');
    expect(acc.balance).toBe(0);
    expect(acc.lifetimeSpent).toBe(20);
  });

  it('charges a job only once (idempotent per jobId)', async () => {
    const a = await ledger.spendForJob('u1', 'job-x', 'image_generation', now);
    const b = await ledger.spendForJob('u1', 'job-x', 'image_generation', now);
    expect(a!.id).toBe(b!.id);
    expect((await store.getAccount('u1')).balance).toBe(18);
  });

  it('refunds a failed job exactly once and ignores unknown jobs', async () => {
    await ledger.spendForJob('u1', 'job-r', 'website_build', now);
    expect((await store.getAccount('u1')).balance).toBe(10);
    const [r1, r2] = await Promise.all([ledger.refundJob('job-r', 'job_failed'), ledger.refundJob('job-r', 'job_failed')]);
    expect(r1!.id).toBe(r2!.id);
    expect((await store.getAccount('u1')).balance).toBe(20);
    expect(await ledger.refundJob('never-charged', 'job_failed')).toBeNull();
    const history = await ledger.history('u1');
    expect(history.map((t) => t.type)).toEqual(['refund', 'spend', 'daily_grant']);
    expect(history[0].amount).toBe(10);
    expect(history[1].amount).toBe(-10);
  });

  it('keeps ledger entries immutable (append-only)', async () => {
    await ledger.applyDailyGrant('u1', now);
    const [tx] = await ledger.history('u1');
    expect(() => {
      (tx as { amount: number }).amount = 9999;
    }).toThrow();
    expect((await ledger.history('u1'))[0].amount).toBe(20);
  });
});

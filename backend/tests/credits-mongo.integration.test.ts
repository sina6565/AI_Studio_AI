/**
 * MongoCreditStore against a real mongod. Skipped unless MONGODB_TEST_URI is
 * set (CI has no MongoDB service; the repo does not ship mongodb-memory-server).
 * Run locally:  MONGODB_TEST_URI=mongodb://127.0.0.1:27017/sina-credits-test npx jest credits-mongo
 */

import mongoose from 'mongoose';
import { MongoCreditStore } from '../src/monetization/store/MongoCreditStore';
import { CreditLedger } from '../src/monetization/CreditLedger';
import { AdRewardService } from '../src/monetization/ads/AdRewardService';
import { DevMockAdProvider } from '../src/monetization/ads/providers';
import { setCreditStore } from '../src/monetization/store';
import { AdSessionModel, CreditAccountModel, CreditTxModel, monetizationModels } from '../src/monetization/store/models';

const uri = process.env.MONGODB_TEST_URI;
const describeMongo = uri ? describe : describe.skip;

describeMongo('MongoCreditStore (real MongoDB)', () => {
  const store = new MongoCreditStore();

  beforeAll(async () => {
    await mongoose.connect(uri!);
    await mongoose.connection.db!.dropDatabase();
    for (const m of monetizationModels) await m.syncIndexes();
  });
  afterAll(async () => {
    await mongoose.connection.db?.dropDatabase();
    await mongoose.disconnect();
  });

  it('never overdraws under 25 concurrent debits', async () => {
    await store.credit('m1', 30, { type: 'admin_adjust', idempotencyKey: 'seed:m1' });
    const results = await Promise.all(
      Array.from({ length: 25 }, (_, i) => store.debit('m1', 10, { type: 'spend', idempotencyKey: `spend:m1-${i}`, jobId: `m1-${i}` })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    const acc = await store.getAccount('m1');
    expect(acc.balance).toBe(0);
    expect(await CreditTxModel.countDocuments({ userId: 'm1', type: 'spend' })).toBe(3);
  });

  it('is idempotent per key under concurrent retries (balance compensated)', async () => {
    await store.credit('m2', 50, { type: 'admin_adjust', idempotencyKey: 'seed:m2' });
    const results = await Promise.all(
      Array.from({ length: 10 }, () => store.debit('m2', 10, { type: 'spend', idempotencyKey: 'spend:same-job', jobId: 'same-job' })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await store.getAccount('m2')).balance).toBe(40);
    expect(await CreditTxModel.countDocuments({ idempotencyKey: 'spend:same-job' })).toBe(1);
  });

  it('holds the per-day ad cap under concurrency', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        store.credit('m3', 5, { type: 'ad_reward', idempotencyKey: `ad:m3-${i}` }, { adCap: { day: '2026-12-10', cap: 3 } })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    const acc = await store.getAccount('m3');
    expect(acc).toMatchObject({ balance: 15, adCount: 3, adDay: '2026-12-10' });
    // a new day resets the counter
    const next = await store.credit('m3', 5, { type: 'ad_reward', idempotencyKey: 'ad:m3-next' }, { adCap: { day: '2026-12-11', cap: 3 } });
    expect(next.ok).toBe(true);
  });

  it('respects maxBalanceAfter (daily-grant cap)', async () => {
    await store.credit('m4', 45, { type: 'admin_adjust', idempotencyKey: 'seed:m4' });
    const r = await store.credit('m4', 10, { type: 'daily_grant', idempotencyKey: 'daily:m4' }, { maxBalanceAfter: 50 });
    expect(r).toMatchObject({ ok: false, reason: 'balance_cap' });
  });

  it('claims an ad session once and reserves provider refs uniquely', async () => {
    const now = new Date();
    const base = { userId: 'm5', provider: 'admob', placement: 'x', nonceHash: 'h', status: 'started' as const, startedAt: now, expiresAt: new Date(now.getTime() + 60_000), reward: 5 };
    await store.createAdSession({ id: 's1', ...base });
    await store.createAdSession({ id: 's2', ...base });
    const claims = await Promise.all(Array.from({ length: 6 }, () => store.claimAdSession('s1', 'h', now, 'm5')));
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await store.claimAdSession('s2', 'wrong', now)).toBeNull();
    expect(await store.claimAdSession('s2', 'h', now)).not.toBeNull();
    expect(await store.reserveProviderRef('s1', 'admob', 'tx-1')).toBe(true);
    expect(await store.reserveProviderRef('s2', 'admob', 'tx-1')).toBe(false);
    expect(await AdSessionModel.countDocuments({ providerRef: 'tx-1' })).toBe(1);
  });

  it('refuses updates and deletes of ledger entries', async () => {
    await expect(CreditTxModel.updateOne({ userId: 'm1' }, { $set: { amount: 999 } })).rejects.toThrow(/append-only/);
    await expect(CreditTxModel.deleteMany({ userId: 'm1' })).rejects.toThrow(/append-only/);
    expect(await CreditAccountModel.countDocuments({ balance: { $lt: 0 } })).toBe(0);
  });

  it('runs the ledger + rewarded-ad services end to end on Mongo', async () => {
    setCreditStore(store);
    try {
      const ledger = new CreditLedger();
      const ads = new AdRewardService([new DevMockAdProvider()]);
      const t0 = new Date('2026-12-10T08:00:00Z');
      process.env.ADS_MIN_WATCH_SECONDS = '15';
      expect((await ledger.getBalance('e2e', t0)).balance).toBe(20);
      const s = await ads.start('e2e', 'dev-mock', 'earn_credits', t0);
      const later = new Date(t0.getTime() + 20_000);
      const [a, b] = await Promise.allSettled([
        ads.complete('e2e', s.sessionId, s.nonce, { mockCompleted: true }, later),
        ads.complete('e2e', s.sessionId, s.nonce, { mockCompleted: true }, later),
      ]);
      expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
      expect((await store.getAccount('e2e')).balance).toBe(25);
      await ledger.spendForJob('e2e', 'job-e2e', 'website_build', later);
      await Promise.all([ledger.refundJob('job-e2e', 'job_failed'), ledger.refundJob('job-e2e', 'job_failed')]);
      expect((await store.getAccount('e2e')).balance).toBe(25);
      expect((await ledger.history('e2e')).map((t) => t.type).sort()).toEqual(['ad_reward', 'daily_grant', 'refund', 'spend']);
    } finally {
      delete process.env.ADS_MIN_WATCH_SECONDS;
      setCreditStore(null);
    }
  });
});

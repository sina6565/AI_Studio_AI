/**
 * HTTP integration: /credits, /plans, and job creation with Plus gating,
 * credit charges and refunds (Mongo models and the queue are mocked; the
 * credit store is the in-memory implementation).
 */

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn() },
}));

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: false, state: 'connecting' }),
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => true),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job } from '../src/database/models';
import jobQueueProcessor from '../src/jobs/JobQueueProcessor';
import { generateToken } from '../src/api/middleware/auth';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';
import orchestrator from '../src/orchestrator/Orchestrator';

const mockJob = Job as unknown as { findById: jest.Mock; create: jest.Mock };
const mockQueue = jobQueueProcessor as unknown as { enqueueJob: jest.Mock; removeJob: jest.Mock };

const FLAGS = [
  'PLUS_GATING_ENABLED',
  'CREDITS_ENFORCEMENT_ENABLED',
  'CREDITS_DAILY_FREE',
  'ADS_MIN_WATCH_SECONDS',
  'ADS_DAILY_CAP_PER_USER',
  'ADS_RATE_LIMIT_PER_MINUTE',
  'FEATURE_PASS_ENABLED',
];
const saved: Record<string, string | undefined> = {};

function fakeJobDoc(fields: Record<string, any>) {
  return { ...fields, id: fields._id, createdAt: new Date(), metadata: fields.metadata || {}, save: jest.fn(async () => undefined) };
}

describe('monetization API', () => {
  const app = createApp();
  const token = generateToken('user-1', 'user@example.com', 'user');
  const admin = generateToken('admin-1', 'admin@example.com', 'admin');
  let store: MemoryCreditStore;

  beforeEach(() => {
    for (const k of FLAGS) saved[k] = process.env[k];
    process.env.CREDITS_DAILY_FREE = '20';
    process.env.ADS_MIN_WATCH_SECONDS = '0';
    process.env.ADS_DAILY_CAP_PER_USER = '10';
    delete process.env.PLUS_GATING_ENABLED;
    delete process.env.CREDITS_ENFORCEMENT_ENABLED;
    store = new MemoryCreditStore();
    setCreditStore(store);
    mockJob.create.mockReset().mockImplementation(async (fields: any) => fakeJobDoc(fields));
    mockQueue.enqueueJob.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    for (const k of FLAGS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    setCreditStore(null);
  });

  const websiteJob = { type: 'website_build', input: { prompt: 'A landing page for a bakery in Shiraz', language: 'en' } };

  it('requires auth for balances and returns the daily grant', async () => {
    expect((await request(app).get('/api/v1/credits/balance')).status).toBe(401);
    const res = await request(app).get('/api/v1/credits/balance').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ balance: 20, enforcement: false, dailyGrant: { grantedToday: 20 } });
  });

  it('lists ad providers honestly (dev-mock on in tests, stubs off)', async () => {
    const res = await request(app).get('/api/v1/credits/ads/providers').set('Authorization', `Bearer ${token}`);
    const byId = Object.fromEntries(res.body.data.providers.map((p: any) => [p.id, p]));
    expect(byId['dev-mock']).toMatchObject({ enabled: true, verification: 'mock' });
    expect(byId.yektanet).toMatchObject({ enabled: false, verification: 'none' });
    expect(byId.admob).toMatchObject({ enabled: false, verification: 'server' });
    expect(byId.tapsell.region).toBe('iran');
  });

  it('runs the full rewarded-ad flow over HTTP and blocks replay', async () => {
    const start = await request(app).post('/api/v1/credits/ads/start').set('Authorization', `Bearer ${token}`).send({ provider: 'dev-mock' });
    expect(start.status).toBe(201);
    const { sessionId, nonce } = start.body.data;
    const body = { sessionId, nonce, payload: { mockCompleted: true } };
    const done = await request(app).post('/api/v1/credits/ads/complete').set('Authorization', `Bearer ${token}`).send(body);
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ credited: 5, balance: 25 });
    const replay = await request(app).post('/api/v1/credits/ads/complete').set('Authorization', `Bearer ${token}`).send(body);
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('AD_NONCE_USED');
    const history = await request(app).get('/api/v1/credits/history').set('Authorization', `Bearer ${token}`);
    expect(history.body.data.map((t: any) => t.type)).toEqual(['ad_reward', 'daily_grant']);
    expect(history.body.data[0].idempotencyKey).toBeUndefined();
  });

  it('sells a temporary feature pass for credits (operator opt-in) and reports it on /plans/me', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    process.env.FEATURE_PASS_ENABLED = 'true';
    process.env.CREDITS_DAILY_FREE = '40';
    const me0 = await request(app).get('/api/v1/plans/me').set('Authorization', `Bearer ${token}`);
    expect(me0.body.data).toMatchObject({ plan: 'free', entitlements: { website_build: false }, passes: [] });
    const buy = await request(app).post('/api/v1/plans/pass').set('Authorization', `Bearer ${token}`).send({ feature: 'website_build' });
    expect(buy.status).toBe(200);
    expect(buy.body.data).toMatchObject({ charged: 30, balance: 10, pass: { feature: 'website_build' } });
    const me1 = await request(app).get('/api/v1/plans/me').set('Authorization', `Bearer ${token}`);
    expect(me1.body.data.entitlements.website_build).toBe(true);
    expect(me1.body.data.passes).toHaveLength(1);
    const poor = await request(app).post('/api/v1/plans/pass').set('Authorization', `Bearer ${token}`).send({ feature: 'game_build' });
    expect(poor.status).toBe(402);
    expect(poor.body.error.code).toBe('INSUFFICIENT_CREDITS');
  });

  it('lists the Iranian fallback (Adivery) and AdMob test units for the app', async () => {
    const res = await request(app).get('/api/v1/credits/ads/providers').set('Authorization', `Bearer ${token}`);
    const byId = Object.fromEntries(res.body.data.providers.map((p: any) => [p.id, p]));
    expect(byId.adivery).toMatchObject({ region: 'iran', enabled: false });
    expect(byId.admob.clientConfig.testAdUnitIds.android).toMatch(/^ca-app-pub-3940256099942544\//);
  });

  it('rejects an unsigned Zarinpal callback and redirects back to /plus', async () => {
    const res = await request(app).get('/api/v1/plans/callback/zarinpal?Authority=A00000000000000000001&Status=OK&u=user-1&t=1&s=x');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/plus?payment=bad_signature');
  });

  it('rate-limits the ad endpoints per user', async () => {
    process.env.ADS_RATE_LIMIT_PER_MINUTE = '3';
    const limited = createApp();
    const t = generateToken('user-rl', 'rl@example.com', 'user');
    const codes: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      codes.push((await request(limited).post('/api/v1/credits/ads/start').set('Authorization', `Bearer ${t}`).send({ provider: 'nope' })).status);
    }
    expect(codes.slice(0, 3)).toEqual([400, 400, 400]);
    expect(codes.slice(3)).toEqual([429, 429]);
  });

  it('keeps every builder open while PLUS_GATING_ENABLED is off (default)', async () => {
    const res = await request(app).post('/api/v1/jobs').set('Authorization', `Bearer ${token}`).send(websiteJob);
    expect(res.status).toBe(201);
    expect((await store.getAccount('user-1')).balance).toBe(0); // not charged either: enforcement off
  });

  it('gates the website builder behind Plus when enabled (admins bypass); 3D assets stay free', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    const res = await request(app).post('/api/v1/jobs').set('Authorization', `Bearer ${token}`).send(websiteJob);
    expect(res.status).toBe(402);
    expect(res.body.error).toMatchObject({ code: 'PLUS_REQUIRED', details: { feature: 'website_build' } });
    // 3D assets are free with credits since the 2026-12-23 owner rule.
    const instant = await request(app).post('/api/v1/assets3d/instant').set('Authorization', `Bearer ${token}`).send({ prompt: 'a small wooden chair' });
    expect(instant.status).toBe(200);
    expect((await request(app).post('/api/v1/jobs').set('Authorization', `Bearer ${admin}`).send(websiteJob)).status).toBe(201);

    // a Plus subscriber passes
    store.setSubscriptionForTest({ userId: 'user-1', plan: 'plus', status: 'active', updatedAt: new Date() });
    expect((await request(app).post('/api/v1/jobs').set('Authorization', `Bearer ${token}`).send(websiteJob)).status).toBe(201);
    const me = await request(app).get('/api/v1/plans/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.data).toMatchObject({ plan: 'plus', entitlements: { website_build: true, game_build: true, asset_3d: true } });
  });

  it('charges credits per job when enforcement is on and refunds a job that never queued', async () => {
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app).post('/api/v1/jobs').set(auth).send(websiteJob)).status).toBe(201); // 20 -> 10
    mockQueue.enqueueJob.mockRejectedValueOnce(new Error('redis down'));
    expect((await request(app).post('/api/v1/jobs').set(auth).send(websiteJob)).status).toBe(503); // charged then refunded
    expect((await store.getAccount('user-1')).balance).toBe(10);
    expect((await request(app).post('/api/v1/jobs').set(auth).send(websiteJob)).status).toBe(201); // 10 -> 0
    const broke = await request(app).post('/api/v1/jobs').set(auth).send(websiteJob);
    expect(broke.status).toBe(402);
    expect(broke.body.error).toMatchObject({ code: 'INSUFFICIENT_CREDITS', details: { required: 10, balance: 0 } });
    const types = (await store.listTransactions('user-1', 20)).map((t) => t.type);
    expect(types).toEqual(['spend', 'refund', 'spend', 'spend', 'daily_grant']);
  });

  it('refunds the charge when a queued job is cancelled', async () => {
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    const res = await request(app).post('/api/v1/jobs').set('Authorization', `Bearer ${token}`).send(websiteJob);
    const jobId = res.body.data.jobId;
    expect((await store.getAccount('user-1')).balance).toBe(10);
    const doc = fakeJobDoc({ _id: jobId, userId: 'user-1', status: 'queued', type: 'website_build' });
    mockJob.findById.mockResolvedValue(doc);
    await orchestrator.cancelJob(jobId);
    await orchestrator.cancelJob(jobId).catch(() => undefined); // second cancel: no double refund
    expect((await store.getAccount('user-1')).balance).toBe(20);
  });

  it('shows plans and refuses checkout until a gateway is live', async () => {
    const plans = await request(app).get('/api/v1/plans');
    expect(plans.status).toBe(200);
    expect(plans.body.data).toMatchObject({ purchasesAvailable: false, gatingEnabled: false });
    expect(plans.body.data.plans.map((p: any) => p.id)).toEqual(['free', 'plus']);
    for (const gateway of ['zarinpal', 'stripe']) {
      const res = await request(app).post('/api/v1/plans/checkout').set('Authorization', `Bearer ${token}`).send({ gateway });
      expect(res.status).toBe(503);
      expect(res.body.error).toMatchObject({ code: 'PAYMENTS_COMING_SOON', details: { gateway, reason: 'not_configured' } });
    }
  });

  it('exposes job prices publicly', async () => {
    const res = await request(app).get('/api/v1/credits/costs');
    expect(res.body.data.costs.website_build).toBe(10);
  });
});

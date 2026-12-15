/**
 * Rewards + Plus extensions: per-provider limits,
 * the ops pause switch, the Plus catalog (per-feature and per-genre prices,
 * slide_puzzle included), quotes, and the development-only mock gateway.
 * Abuse cases are the point: forged/unauthenticated callbacks, replays,
 * cross-user use, client-chosen amounts, and anything enabled in production.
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
import { generateToken } from '../src/api/middleware/auth';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';
import { AdRewardService } from '../src/monetization/ads/AdRewardService';
import { AdSenseH5Provider, DevMockAdProvider } from '../src/monetization/ads/providers';
import { getMonetizationConfig } from '../src/monetization/config';
import { costForJob, getPlusCatalog } from '../src/monetization/plusCatalog';
import { beforeJobCreate } from '../src/monetization/jobBilling';
import { MockGateway } from '../src/monetization/payments';
import { GAME_GENRES } from '../src/game/godot/genres/registry';

const FLAGS: Record<string, string | undefined> = {
  ADS_MIN_WATCH_SECONDS: '0',
  ADS_DAILY_CAP_PER_USER: '10',
  ADS_REWARD_CREDITS: '5',
  CREDITS_DAILY_FREE: '0',
  ADS_REWARDS_PAUSED: undefined,
  ADS_PROVIDER_LIMITS_JSON: undefined,
  ADSENSE_H5_ENABLED: undefined,
  ADSENSE_CLIENT_ID: undefined,
  PLUS_FEATURE_COSTS_JSON: undefined,
  PLUS_PRICE_MONTHLY_IRT: undefined,
  PLUS_PRICING_DECIDED: undefined,
  PAYMENTS_MOCK_ENABLED: undefined,
  CREDITS_ENFORCEMENT_ENABLED: undefined,
  PLUS_GATING_ENABLED: undefined,
  CREDIT_COSTS_JSON: undefined,
};
const saved: Record<string, string | undefined> = {};

function applyEnv(): void {
  for (const [k, v] of Object.entries(FLAGS)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}
function restoreEnv(): void {
  for (const k of Object.keys(FLAGS)) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}

const token = generateToken('user-1', 'user@example.com', 'user');
const other = generateToken('user-2', 'other@example.com', 'user');
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe('reward limits and switches', () => {
  let store: MemoryCreditStore;
  beforeEach(() => {
    applyEnv();
    store = new MemoryCreditStore();
    setCreditStore(store);
  });
  afterEach(() => {
    restoreEnv();
    setCreditStore(null);
  });

  it('ignores any amount the client sends: the reward is the server’s', async () => {
    const app = createApp();
    const start = await request(app).post('/api/v1/credits/ads/start').set(auth(token)).send({ provider: 'dev-mock', reward: 9999 });
    const { sessionId, nonce } = start.body.data;
    const done = await request(app)
      .post('/api/v1/credits/ads/complete')
      .set(auth(token))
      .send({ sessionId, nonce, credits: 9999, payload: { mockCompleted: true, reward: 9999, amount: 9999 } });
    expect(done.body.data.credited).toBe(5);
  });

  it('gives client-attested AdSense a small reward and a tight daily cap by default', async () => {
    process.env.ADSENSE_H5_ENABLED = 'true';
    process.env.ADSENSE_CLIENT_ID = 'ca-pub-0000000000000000';
    const svc = new AdRewardService([new DevMockAdProvider(), new AdSenseH5Provider()]);
    expect(svc.limitsFor('adsense-h5')).toEqual({ reward: 2, dailyCap: 3 });
    expect(svc.limitsFor('dev-mock')).toEqual({ reward: 5, dailyCap: 10 });
    const t0 = new Date('2026-12-16T08:00:00Z');
    for (let i = 0; i < 3; i += 1) {
      const s = await svc.start('u1', 'adsense-h5', 'earn_credits', t0);
      const r = await svc.complete('u1', s.sessionId, s.nonce, { event: 'adViewed' }, t0);
      expect(r.credited).toBe(2);
    }
    await expect(svc.start('u1', 'adsense-h5', 'earn_credits', t0)).rejects.toMatchObject({ code: 'AD_DAILY_CAP' });
    // other networks keep their own budget
    const s = await svc.start('u1', 'dev-mock', 'earn_credits', t0);
    expect((await svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true }, t0)).credited).toBe(5);
  });

  it('never lets a per-provider override exceed the global reward or cap', () => {
    process.env.ADS_PROVIDER_LIMITS_JSON = JSON.stringify({ 'dev-mock': { reward: 500, dailyCap: 900 }, 'BAD ID': { reward: 1 } });
    const svc = new AdRewardService([new DevMockAdProvider()]);
    expect(svc.limitsFor('dev-mock')).toEqual({ reward: 5, dailyCap: 10 });
    process.env.ADS_PROVIDER_LIMITS_JSON = '{not json';
    expect(getMonetizationConfig().ads.providerLimits['adsense-h5']).toEqual({ reward: 2, dailyCap: 3 });
  });

  it('pauses new sessions and payouts with ADS_REWARDS_PAUSED', async () => {
    const svc = new AdRewardService([new DevMockAdProvider()]);
    const s = await svc.start('u1', 'dev-mock');
    process.env.ADS_REWARDS_PAUSED = 'true';
    await expect(svc.start('u1', 'dev-mock')).rejects.toMatchObject({ code: 'AD_REWARDS_PAUSED' });
    await expect(svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true })).rejects.toMatchObject({ code: 'AD_REWARDS_PAUSED' });
    delete process.env.ADS_REWARDS_PAUSED;
    expect((await svc.complete('u1', s.sessionId, s.nonce, { mockCompleted: true })).credited).toBe(5);
  });

  it('requires auth on every reward and credit endpoint except the signed callbacks', async () => {
    const app = createApp();
    const calls: Array<[string, string]> = [
      ['get', '/api/v1/credits/balance'],
      ['get', '/api/v1/credits/history'],
      ['get', '/api/v1/credits/ads/providers'],
      ['post', '/api/v1/credits/ads/start'],
      ['post', '/api/v1/credits/ads/complete'],
      ['get', '/api/v1/credits/ads/sessions'],
      ['get', '/api/v1/plans/me'],
      ['get', '/api/v1/plans/quote?feature=game'],
      ['post', '/api/v1/plans/checkout'],
      ['post', '/api/v1/plans/checkout/mock/confirm'],
    ];
    for (const [method, url] of calls) {
      const res = await (request(app) as any)[method](url).send({});
      expect([url, res.status]).toEqual([url, 401]);
    }
  });
});

describe('Plus catalog and pricing', () => {
  beforeEach(() => {
    applyEnv();
    setCreditStore(new MemoryCreditStore());
  });
  afterEach(() => {
    restoreEnv();
    setCreditStore(null);
  });

  it('prices game, website and 3D character, every genre including slide_puzzle, as placeholders', () => {
    const c = getPlusCatalog();
    expect(c.features.map((f) => f.id)).toEqual(['game', 'website', 'character_3d']);
    expect(c.features.every((f) => f.pricingStatus === 'placeholder')).toBe(true);
    expect(c.needsOwnerDecision).toBe(true);
    expect(c.gameGenres.map((g) => g.id)).toEqual([...GAME_GENRES]);
    expect(c.gameGenres.find((g) => g.id === 'slide_puzzle')!.credits).toBe(6);
    expect(c.subscription).toEqual({ monthlyIrt: null, monthlyUsd: null, pricingStatus: 'placeholder' });
  });

  it('takes operator overrides and ignores invalid ones', () => {
    process.env.PLUS_FEATURE_COSTS_JSON = JSON.stringify({ game: 12, website: -1, character_3d: 'x', genres: { slide_puzzle: 4, nope: 1 } });
    process.env.PLUS_PRICE_MONTHLY_IRT = '990000';
    process.env.PLUS_PRICING_DECIDED = 'true';
    const c = getPlusCatalog();
    expect(c.features.find((f) => f.id === 'game')!.credits).toBe(12);
    expect(c.features.find((f) => f.id === 'website')!.credits).toBe(10);
    expect(c.features.find((f) => f.id === 'character_3d')!.credits).toBe(8);
    expect(c.gameGenres.find((g) => g.id === 'slide_puzzle')!.credits).toBe(4);
    expect(c.gameGenres.find((g) => g.id === 'quiz')!.credits).toBe(12);
    expect(c.gameGenres.some((g) => g.id === 'nope')).toBe(false);
    expect(c.subscription.monthlyIrt).toBe(990000);
    expect(c.needsOwnerDecision).toBe(false);
  });

  it('charges a game build by its genre on the server (enforcement on)', async () => {
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    process.env.CREDITS_DAILY_FREE = '20';
    expect(costForJob('game_build', { genre: 'slide_puzzle' })).toBe(6);
    expect(costForJob('game_build', { genre: 'auto' })).toBe(10);
    expect(costForJob('game_build', { genre: 'free-please' })).toBe(10);
    expect(costForJob('website_build', { genre: 'slide_puzzle' })).toBe(10);
    const r = await beforeJobCreate({ userId: 'g1', jobType: 'game_build', jobId: 'job-sp-1', input: { prompt: 'x', genre: 'slide_puzzle' } });
    expect(r.charged).toBe(6);
    // idempotent per job id
    const again = await beforeJobCreate({ userId: 'g1', jobType: 'game_build', jobId: 'job-sp-1', input: { prompt: 'x', genre: 'slide_puzzle' } });
    expect(again.charged).toBe(6);
  });

  it('serves the public catalog and an authenticated quote', async () => {
    const app = createApp();
    const cat = await request(app).get('/api/v1/plans/catalog');
    expect(cat.status).toBe(200);
    expect(cat.body.data.features[0]).toEqual({ id: 'game', entitlement: 'game_build', credits: 10, pricingStatus: 'placeholder' });
    expect(cat.body.data.enforcement).toBe(false);
    const q = await request(app).get('/api/v1/plans/quote?feature=game&genre=slide_puzzle').set(auth(token));
    expect(q.status).toBe(200);
    expect(q.body.data).toMatchObject({ feature: 'game', genre: 'slide_puzzle', credits: 0, listCredits: 6, affordable: true, entitled: true });
    expect((await request(app).get('/api/v1/plans/quote?feature=hack').set(auth(token))).status).toBe(400);
    expect((await request(app).get('/api/v1/plans/quote?feature=game&genre=nope').set(auth(token))).status).toBe(400);
  });

  it('lists the 3D character entitlement under Plus', async () => {
    const app = createApp();
    const me = await request(app).get('/api/v1/plans/me').set(auth(token));
    expect(me.body.data.entitlements).toMatchObject({ character_3d: true });
  });
});

describe('mock payment gateway (development only)', () => {
  let store: MemoryCreditStore;
  beforeEach(() => {
    applyEnv();
    store = new MemoryCreditStore();
    setCreditStore(store);
  });
  afterEach(() => {
    restoreEnv();
    setCreditStore(null);
  });

  it('is off by default and hidden from the gateway list', async () => {
    const app = createApp();
    const plans = await request(app).get('/api/v1/plans');
    expect(plans.body.data.gateways.map((g: any) => g.id)).toEqual(['zarinpal', 'stripe']);
    expect((await request(app).post('/api/v1/plans/checkout').set(auth(token)).send({ gateway: 'mock' })).status).toBe(400);
    expect((await request(app).post('/api/v1/plans/checkout/mock/confirm').set(auth(token)).send({ reference: 'mock_' + 'a'.repeat(30) })).status).toBe(404);
  });

  it('can never be enabled in production', () => {
    process.env.PAYMENTS_MOCK_ENABLED = 'true';
    expect(getMonetizationConfig({ ...process.env, NODE_ENV: 'production' }).payments.mock.enabled).toBe(false);
    expect(getMonetizationConfig({ ...process.env, NODE_ENV: 'production', ADS_DEV_MOCK_ENABLED: 'true' }).ads.devMockEnabled).toBe(false);
  });

  it('activates Plus once, only for the user who started checkout', async () => {
    process.env.PAYMENTS_MOCK_ENABLED = 'true';
    const app = createApp();
    const co = await request(app).post('/api/v1/plans/checkout').set(auth(token)).send({ gateway: 'mock' });
    expect(co.status).toBe(200);
    const { reference } = co.body.data;
    expect(reference).toMatch(/^mock_/);
    const stolen = await request(app).post('/api/v1/plans/checkout/mock/confirm').set(auth(other)).send({ reference });
    expect(stolen.status).toBe(404);
    const ok = await request(app).post('/api/v1/plans/checkout/mock/confirm').set(auth(token)).send({ reference });
    expect(ok.status).toBe(200);
    expect(ok.body.data.plan).toBe('plus');
    const again = await request(app).post('/api/v1/plans/checkout/mock/confirm').set(auth(token)).send({ reference });
    expect(again.status).toBe(404);
    expect((await store.getSubscription('user-1'))!.plan).toBe('plus');
    expect(await store.getSubscription('user-2')).toBeNull();
  });

  it('refuses an expired checkout reference', async () => {
    process.env.PAYMENTS_MOCK_ENABLED = 'true';
    const gw = new MockGateway();
    const s = await gw.createCheckout({ userId: 'u9', plan: 'plus', interval: 'monthly' });
    await expect(gw.confirm('u9', s.reference, new Date(Date.now() + MockGateway.TTL_MS + 1000))).rejects.toMatchObject({ code: 'PAYMENT_EXPIRED' });
    await expect(gw.confirm('u9', s.reference)).rejects.toMatchObject({ code: 'PAYMENT_NOT_FOUND' });
  });
});

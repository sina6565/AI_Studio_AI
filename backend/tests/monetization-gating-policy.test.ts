/**
 * Owner rule 2026-12-23: Plus-only = website builder, game builder, 3D character
 * (+ the game's APK export). Everything else is free with credits. Video needs a
 * fresh, server-verified rewarded-ad view before EACH generation (one-time token).
 *
 * Unit tests for policy.ts + adGate.ts and HTTP tests for every gate.
 * Mongo models and the queue are mocked; the credit store is in memory; ads use dev-mock.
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
import {
  AD_GATED_JOB_TYPES,
  PLUS_LOCKED_FEATURES,
  PLUS_ONLY_FEATURES,
  adGatePlacement,
  featureForJobType,
  requiresAdGate,
} from '../src/monetization/policy';
import { PLUS_ONLY_FEATURES as PRICING_PLUS_ONLY } from '../src/monetization/pricing';
import { AdRewardService } from '../src/monetization/ads/AdRewardService';
import { DevMockAdProvider } from '../src/monetization/ads/providers';
import { consumeAdGateToken, parseAdGateToken } from '../src/monetization/ads/adGate';
import { beforeJobCreate } from '../src/monetization/jobBilling';

const mockJob = Job as unknown as { findById: jest.Mock; create: jest.Mock };
const mockQueue = jobQueueProcessor as unknown as { enqueueJob: jest.Mock };

const FLAGS = [
  'PLUS_GATING_ENABLED',
  'CREDITS_ENFORCEMENT_ENABLED',
  'CREDITS_DAILY_FREE',
  'ADS_MIN_WATCH_SECONDS',
  'ADS_DAILY_CAP_PER_USER',
  'ADS_RATE_LIMIT_PER_MINUTE',
  'VIDEO_AD_GATE_ENABLED',
  'VIDEO_AD_GATE_EXEMPT_PLUS',
  'AD_GATE_TOKEN_TTL_SECONDS',
  'FEATURE_PASS_ENABLED',
  'GROQ_ENABLED',
];
const saved: Record<string, string | undefined> = {};
let store: MemoryCreditStore;

function fakeJobDoc(fields: Record<string, any>) {
  return { ...fields, id: fields._id, createdAt: new Date(), metadata: fields.metadata || {}, save: jest.fn(async () => undefined) };
}

beforeEach(() => {
  for (const k of FLAGS) saved[k] = process.env[k];
  for (const k of FLAGS) delete process.env[k];
  process.env.CREDITS_DAILY_FREE = '20';
  process.env.ADS_MIN_WATCH_SECONDS = '0';
  process.env.ADS_RATE_LIMIT_PER_MINUTE = '1000';
  store = new MemoryCreditStore();
  setCreditStore(store);
  mockJob.create.mockReset().mockImplementation(async (fields: any) => fakeJobDoc(fields));
  mockQueue.enqueueJob.mockReset().mockResolvedValue(undefined);
  // A fake video-capable provider so createJob reaches the monetization gates.
  jest.spyOn(orchestrator, 'getAvailableProviders').mockReturnValue([{ name: 'fake-video' } as any]);
  jest.spyOn((orchestrator as any).router, 'route').mockResolvedValue({ providerName: 'fake-video' });
});
afterEach(() => {
  for (const k of FLAGS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  setCreditStore(null);
  jest.restoreAllMocks();
});

describe('policy (single source of truth)', () => {
  it('lists exactly website, game and 3D character as Plus-only (pricing reads the same list)', () => {
    expect([...PLUS_ONLY_FEATURES]).toEqual(['website_build', 'game_build', 'character_3d']);
    expect(PRICING_PLUS_ONLY).toBe(PLUS_ONLY_FEATURES);
    // The APK export is part of the game builder and locked with it.
    expect(PLUS_LOCKED_FEATURES).toEqual(['website_build', 'game_build', 'character_3d', 'apk_export']);
  });

  it('maps job types: builders are Plus, media is free with credits, video is ad-gated', () => {
    expect(featureForJobType('website_build')).toBe('website_build');
    for (const t of ['game_build', 'game_edit', 'game_creation', 'game_3d_build', 'game_3d_preview']) expect(featureForJobType(t)).toBe('game_build');
    expect(featureForJobType('character_generation')).toBe('character_3d');
    for (const t of ['image_generation', 'audio_generation', 'text_to_speech', 'asset_3d_generation', 'animation_generation', 'video_generation', 'text_generation']) {
      expect(featureForJobType(t)).toBeNull();
    }
    expect(AD_GATED_JOB_TYPES).toEqual(['video_generation']);
    expect(requiresAdGate('video_generation')).toBe(true);
    expect(requiresAdGate('image_generation')).toBe(false);
    expect(adGatePlacement('video_generation')).toBe('gate:video_generation');
  });

  it('parses only well-formed ad-gate tokens', () => {
    expect(parseAdGateToken('0f3a1c2e-1111-4222-8333-944445555666.abcdefghijklmnop')).toEqual({ sessionId: '0f3a1c2e-1111-4222-8333-944445555666', nonce: 'abcdefghijklmnop' });
    for (const bad of [undefined, '', 'nodot', '.x', 'abc.', 'a b.c', `${'a'.repeat(300)}.b`, { $ne: null }]) expect(parseAdGateToken(bad)).toBeNull();
  });
});

describe('ad gate (unit)', () => {
  const t0 = new Date('2027-01-10T10:00:00Z');
  const at = (s: number) => new Date(t0.getTime() + s * 1000);
  const svc = new AdRewardService([new DevMockAdProvider()]);

  async function watchGateAd(userId: string, when = t0) {
    const s = await svc.start(userId, 'dev-mock', adGatePlacement('video_generation'), when);
    const done = await svc.complete(userId, s.sessionId, s.nonce, { mockCompleted: true }, new Date(when.getTime() + 1000));
    return { s, done };
  }

  it('a verified gate ad pays no credits, ignores the reward caps and returns a one-time token', async () => {
    process.env.ADS_DAILY_CAP_PER_USER = '0'; // earning is capped out today ...
    await expect(svc.start('u1', 'dev-mock', 'earn_credits', t0)).rejects.toMatchObject({ code: 'AD_DAILY_CAP' });
    const { s, done } = await watchGateAd('u1'); // ... the mandatory video ad still works
    expect(s.reward).toBe(0);
    expect(done).toMatchObject({ status: 'completed', credited: 0, adGateToken: `${s.sessionId}.${s.nonce}` });
    expect((await store.getAccount('u1')).balance).toBe(0);
  });

  it('refuses unknown gate placements', async () => {
    await expect(svc.start('u1', 'dev-mock', 'gate:website_build', t0)).rejects.toMatchObject({ code: 'AD_GATE_INVALID_PLACEMENT', statusCode: 400 });
  });

  it('is single use, bound to the user and the job type, and expires', async () => {
    const { done } = await watchGateAd('u1');
    const token = done.adGateToken!;
    await expect(consumeAdGateToken('u2', 'video_generation', token, 'job-x', at(5))).rejects.toMatchObject({ code: 'AD_GATE_INVALID', statusCode: 403 });
    await expect(consumeAdGateToken('u1', 'image_generation', token, 'job-x', at(5))).rejects.toMatchObject({ code: 'AD_GATE_INVALID' });
    await expect(consumeAdGateToken('u1', 'video_generation', token, 'job-1', at(5))).resolves.toBeTruthy();
    await expect(consumeAdGateToken('u1', 'video_generation', token, 'job-2', at(6))).rejects.toMatchObject({ code: 'AD_GATE_USED', statusCode: 409 });

    process.env.AD_GATE_TOKEN_TTL_SECONDS = '60';
    const late = await watchGateAd('u1', at(100));
    await expect(consumeAdGateToken('u1', 'video_generation', late.done.adGateToken, 'job-3', at(100 + 62))).rejects.toMatchObject({ code: 'AD_GATE_EXPIRED', statusCode: 410 });
  });

  it('needs a completed (verified) view and a gate placement', async () => {
    const started = await svc.start('u1', 'dev-mock', adGatePlacement('video_generation'), t0);
    await expect(consumeAdGateToken('u1', 'video_generation', `${started.sessionId}.${started.nonce}`, 'j', at(2))).rejects.toMatchObject({ code: 'AD_GATE_NOT_VERIFIED', statusCode: 403 });
    const earn = await svc.start('u1', 'dev-mock', 'earn_credits', at(3));
    await svc.complete('u1', earn.sessionId, earn.nonce, { mockCompleted: true }, at(4));
    await expect(consumeAdGateToken('u1', 'video_generation', `${earn.sessionId}.${earn.nonce}`, 'j', at(5))).rejects.toMatchObject({ code: 'AD_GATE_INVALID' });
    await expect(consumeAdGateToken('u1', 'video_generation', undefined, 'j', at(5))).rejects.toMatchObject({ code: 'AD_REQUIRED', statusCode: 403 });
  });

  it('gives the view back when credits are short, so the user can retry', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    process.env.CREDITS_DAILY_FREE = '0';
    const { done } = await watchGateAd('poor');
    await expect(beforeJobCreate({ userId: 'poor', jobType: 'video_generation', jobId: 'v1', adGateToken: done.adGateToken }))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_CREDITS' });
    // still unused: a second attempt reaches the credit check again, not AD_GATE_USED
    await expect(beforeJobCreate({ userId: 'poor', jobType: 'video_generation', jobId: 'v2', adGateToken: done.adGateToken }))
      .rejects.toMatchObject({ code: 'INSUFFICIENT_CREDITS' });
  });
});

describe('HTTP gates', () => {
  const app = createApp();
  const free = generateToken('free-1', 'free@example.com', 'user');
  const other = generateToken('free-2', 'other@example.com', 'user');
  const plus = generateToken('plus-1', 'plus@example.com', 'user');
  const admin = generateToken('admin-1', 'admin@example.com', 'admin');
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const websiteJob = { type: 'website_build', input: { prompt: 'A landing page for a bakery in Shiraz', language: 'en' } };
  const gameJob = { type: 'game_build', input: { prompt: 'collect stars on the moon', genre: 'arena3d' } };
  const characterJob = { type: 'character_generation', input: { prompt: 'a friendly robot guide' } };
  const videoJob = { type: 'video_generation', input: { prompt: 'a red planet sunrise, slow dolly' } };
  const imageJob = { type: 'image_generation', input: { prompt: 'a glass city at night' } };

  beforeEach(() => {
    store.setSubscriptionForTest({ userId: 'plus-1', plan: 'plus', status: 'active', updatedAt: new Date() });
  });

  async function gateToken(t: string): Promise<string> {
    const start = await request(app).post('/api/v1/credits/ads/start').set(auth(t)).send({ provider: 'dev-mock', placement: 'gate:video_generation' });
    expect(start.status).toBe(201);
    const done = await request(app).post('/api/v1/credits/ads/complete').set(auth(t))
      .send({ sessionId: start.body.data.sessionId, nonce: start.body.data.nonce, payload: { mockCompleted: true } });
    expect(done.status).toBe(200);
    expect(done.body.data.credited).toBe(0);
    return done.body.data.adGateToken;
  }

  it('flags off (default): every feature stays open and video needs no ad', async () => {
    for (const job of [websiteJob, gameJob, characterJob, videoJob, imageJob]) {
      const res = await request(app).post('/api/v1/jobs').set(auth(free)).send(job);
      expect([job.type, res.status]).toEqual([job.type, 201]);
    }
  });

  it('blocks free users from the website, game and 3D character builders with 402 PLUS_REQUIRED', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    for (const [job, feature] of [[websiteJob, 'website_build'], [gameJob, 'game_build'], [characterJob, 'character_3d']] as const) {
      const res = await request(app).post('/api/v1/jobs').set(auth(free)).send(job);
      expect(res.status).toBe(402);
      expect(res.body.error).toMatchObject({ code: 'PLUS_REQUIRED', details: { feature, upgradeUrl: '/plus' } });
      expect(res.body.error.details.messages.fa).toMatch(/SINA Plus/);
    }
    // the game design helper is part of the game builder
    process.env.GROQ_ENABLED = 'false';
    const design = await request(app).post('/api/v1/game3d/design').set(auth(free)).send({});
    expect(design.status).toBe(402);
    expect(design.body.error.details.feature).toBe('game_build');
    // Plus and admins pass
    for (const t of [plus, admin]) {
      for (const job of [websiteJob, gameJob, characterJob]) expect((await request(app).post('/api/v1/jobs').set(auth(t)).send(job)).status).toBe(201);
    }
  });

  it('keeps free features open for free users (credits only)', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    const res = await request(app).post('/api/v1/jobs').set(auth(free)).send(imageJob);
    expect(res.status).toBe(201);
    expect((await store.getAccount('free-1')).balance).toBe(18); // 20 daily - 2 for an image
    expect((await request(app).post('/api/v1/assets3d/instant').set(auth(free)).send({ prompt: 'a small wooden chair' })).status).toBe(200);
  });

  it('a 3D figure for a character (purpose "character") is the Plus-only 3D character, also on the 3D asset routes', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    for (const path of ['/api/v1/assets3d', '/api/v1/assets3d/instant']) {
      const res = await request(app).post(path).set(auth(free)).send({ prompt: 'robot knight character figure', mode: 'procedural', heightM: 1.8, purpose: 'character' });
      expect([path, res.status]).toEqual([path, 402]);
      expect(res.body.error).toMatchObject({ code: 'PLUS_REQUIRED', details: { feature: 'character_3d' } });
    }
    // The same pipeline without the marker is a free 3D asset.
    expect((await request(app).post('/api/v1/assets3d/instant').set(auth(free)).send({ prompt: 'a small wooden chair', purpose: 'asset' })).status).toBe(200);
    // Plus passes.
    expect((await request(app).post('/api/v1/assets3d/instant').set(auth(plus)).send({ prompt: 'robot knight', purpose: 'character' })).status).toBe(200);
  });

  it('video: blocked without an ad token, allowed once with a verified one, replay rejected', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    const none = await request(app).post('/api/v1/jobs').set(auth(free)).send(videoJob);
    expect(none.status).toBe(403);
    expect(none.body.error).toMatchObject({ code: 'AD_REQUIRED', details: { placement: 'gate:video_generation' } });
    expect(none.body.error.details.messages.fa).toBeTruthy();

    const token = await gateToken(free);
    // someone else's token is useless
    expect((await request(app).post('/api/v1/jobs').set(auth(other)).send({ ...videoJob, adGateToken: token })).body.error.code).toBe('AD_GATE_INVALID');
    const ok = await request(app).post('/api/v1/jobs').set(auth(free)).send({ ...videoJob, adGateToken: token });
    expect(ok.status).toBe(201);
    expect(mockJob.create.mock.calls.at(-1)[0].input).toEqual(videoJob.input);
    const replay = await request(app).post('/api/v1/jobs').set(auth(free)).send({ ...videoJob, adGateToken: token });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('AD_GATE_USED');

    // header form + /generate/video (token stripped from the job input)
    const t2 = await gateToken(free);
    expect((await request(app).post('/api/v1/jobs').set(auth(free)).set('X-Ad-Gate-Token', t2).send(videoJob)).status).toBe(201);
    const t3 = await gateToken(free);
    const gen = await request(app).post('/api/v1/generate/video').set(auth(free)).send({ ...videoJob.input, adGateToken: t3 });
    expect(gen.status).toBe(202);
    expect(mockJob.create.mock.calls.at(-1)[0].input).toEqual(videoJob.input);
    expect((await request(app).post('/api/v1/generate/video').set(auth(free)).send({ ...videoJob.input, adGateToken: t3 })).status).toBe(409);
  });

  it('video: a mandatory ad even with credits; Plus and admins are exempt (assumption), unless configured otherwise', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    process.env.CREDITS_ENFORCEMENT_ENABLED = 'true';
    process.env.CREDITS_DAILY_FREE = '100';
    expect((await request(app).post('/api/v1/jobs').set(auth(free)).send(videoJob)).status).toBe(403);
    expect((await request(app).post('/api/v1/jobs').set(auth(plus)).send(videoJob)).status).toBe(201);
    expect((await request(app).post('/api/v1/jobs').set(auth(admin)).send(videoJob)).status).toBe(201);
    process.env.VIDEO_AD_GATE_EXEMPT_PLUS = 'false';
    expect((await request(app).post('/api/v1/jobs').set(auth(plus)).send(videoJob)).body.error.code).toBe('AD_REQUIRED');
  });

  it('VIDEO_AD_GATE_ENABLED can switch the video ad on or off independently of the Plus gate', async () => {
    process.env.VIDEO_AD_GATE_ENABLED = 'true';
    expect((await request(app).post('/api/v1/jobs').set(auth(free)).send(videoJob)).status).toBe(403);
    expect((await request(app).post('/api/v1/jobs').set(auth(free)).send(websiteJob)).status).toBe(201); // Plus gate still off
    process.env.PLUS_GATING_ENABLED = 'true';
    process.env.VIDEO_AD_GATE_ENABLED = 'false';
    expect((await request(app).post('/api/v1/jobs').set(auth(free)).send(videoJob)).status).toBe(201);
  });

  it('publishes the policy', async () => {
    process.env.PLUS_GATING_ENABLED = 'true';
    const res = await request(app).get('/api/v1/credits/policy');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      plusOnly: ['website_build', 'game_build', 'character_3d'],
      plusFeatureParent: { apk_export: 'game_build' },
      adGated: [{ jobType: 'video_generation', placement: 'gate:video_generation' }],
      flags: { plusGatingEnabled: true, adGateEnabled: true, adGateExemptPlus: true, creditsEnforced: false },
    });
  });
});

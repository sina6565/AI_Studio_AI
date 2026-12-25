/**
 * SINA Video Router: registry, licence rule, fallback logic and the ad-gate
 * integration (mocked engines, no network).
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
import rawRegistry from '../src/video/engines.json';
import {
  buildArgs, clampSeconds, enginePlan, licenceAllowsCommercialUse, listEngines, publicEngine, serverTokenFor, sizeFor, validateRegistry,
  VideoEngine, VideoEngineDef,
} from '../src/video/registry';
import * as videoRouter from '../src/video/router';
import { classifyVideoError, pickVideoFile, routeVideo, ClientFactory, VideoRouterError } from '../src/video/router';
import { checkTicket, issueTicket, resetTicketsForTest, spendTicket } from '../src/video/tickets';
import { HfSpaceError } from '../src/providers/hfSpaces/GradioSpaceClient';

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(32, 1)]);
const FAKE_TOKEN = 'placeholder-value-for-tests-only';
const defs = (rawRegistry as { engines: VideoEngineDef[] }).engines;

describe('engine registry', () => {
  it('ships a valid registry with Wan, LTX-Video and CogVideoX engines and a slot for our own Space', () => {
    expect(() => validateRegistry(rawRegistry)).not.toThrow();
    const ids = defs.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['wan-2.2-ti2v-5b', 'ltx-video-distilled', 'cogvideox-2b', 'cogvideox-5b', 'sina-own-space']));
    for (const d of defs) {
      expect(d.licence.url).toMatch(/^https:\/\//);
      expect(d.limits.maxSeconds).toBeGreaterThan(0);
    }
  });

  it('rejects malformed entries', () => {
    const good = defs[0];
    expect(() => validateRegistry({ engines: [] })).toThrow();
    expect(() => validateRegistry({ engines: [good, good] })).toThrow(/duplicate/);
    expect(() => validateRegistry({ engines: [{ ...good, endpoint: { ...good.endpoint, spaceId: 'not a space' } }] })).toThrow(/spaceId/);
    expect(() => validateRegistry({ engines: [{ ...good, endpoint: { ...good.endpoint, args: ['$nope', '$prompt'] } }] })).toThrow(/placeholder/);
    expect(() => validateRegistry({ engines: [{ ...good, endpoint: { ...good.endpoint, args: [1, 2] } }] })).toThrow(/\$prompt/);
    expect(() => validateRegistry({ engines: [{ ...good, licence: { ...good.licence, commercialUse: 'maybe' } }] })).toThrow(/licence/);
  });

  it('never enables an engine whose licence does not allow commercial use, whatever the config says', () => {
    expect(licenceAllowsCommercialUse('yes')).toBe(true);
    expect(licenceAllowsCommercialUse('conditional')).toBe(true);
    expect(licenceAllowsCommercialUse('registration')).toBe(false);
    expect(licenceAllowsCommercialUse('no')).toBe(false);
    const cog5 = listEngines({}).find((e) => e.id === 'cogvideox-5b')!;
    expect(cog5).toMatchObject({ enabled: false, disabledReason: 'licence', browser: false });
    const forced = listEngines({}, [{ ...defs[0], id: 'research-only', enabled: true, licence: { ...defs[0].licence, commercialUse: 'no' } }]);
    expect(forced[0]).toMatchObject({ enabled: false, disabledReason: 'licence' });
    // the env order cannot switch it on either
    expect(enginePlan('research-only', { VIDEO_ROUTER_ENGINES: 'research-only' }, forced.map((e) => e as VideoEngineDef))).toEqual([]);
  });

  it('default plan: public engines in registry order; our own Space only once HF_VIDEO_SPACE is set, and then first', () => {
    expect(enginePlan(undefined, {}).map((e) => e.id)).toEqual(['ltx-video-distilled', 'wan-2.2-ti2v-5b', 'cogvideox-2b', 'ltx-2.5']);
    expect(listEngines({}).find((e) => e.id === 'sina-own-space')).toMatchObject({ enabled: false, disabledReason: 'no_space' });
    const env = { HF_VIDEO_SPACE: 'sister-account/sina-video', HF_VIDEO_API: '/make_video' };
    const plan = enginePlan(undefined, env);
    expect(plan[0]).toMatchObject({ id: 'sina-own-space', spaceId: 'sister-account/sina-video', api: '/make_video', browser: true });
    expect(listEngines({ HF_VIDEO_SPACE: 'bad id' }).find((e) => e.id === 'sina-own-space')?.enabled).toBe(false);
  });

  it('a private own Space is server-only: its id is not shown to browsers', () => {
    const env = { HF_VIDEO_SPACE: 'sister-account/sina-video', HF_VIDEO_SPACE_PRIVATE: 'true' };
    const own = listEngines(env).find((e) => e.id === 'sina-own-space')!;
    expect(own).toMatchObject({ enabled: true, browser: false });
    expect(publicEngine(own).spaceId).toBeNull();
  });

  it('VIDEO_ROUTER_ENGINES picks order and subset; VIDEO_ROUTER_DISABLED_ENGINES switches engines off', () => {
    expect(enginePlan(undefined, { VIDEO_ROUTER_ENGINES: 'cogvideox-2b,ltx-video-distilled' }).map((e) => e.id)).toEqual(['cogvideox-2b', 'ltx-video-distilled']);
    expect(enginePlan(undefined, { VIDEO_ROUTER_DISABLED_ENGINES: 'ltx-video-distilled, ltx-2.5' }).map((e) => e.id)).toEqual(['wan-2.2-ti2v-5b', 'cogvideox-2b']);
  });

  it('a requested engine goes first and the rest stay as fallbacks; unknown or disabled requests are ignored', () => {
    expect(enginePlan('cogvideox-2b', {}).map((e) => e.id)).toEqual(['cogvideox-2b', 'ltx-video-distilled', 'wan-2.2-ti2v-5b', 'ltx-2.5']);
    expect(enginePlan('cogvideox-5b', {})[0].id).toBe('ltx-video-distilled');
    expect(enginePlan('nope', {})[0].id).toBe('ltx-video-distilled');
  });

  it('builds each engine call from one request shape, within its limits', () => {
    const ltx = listEngines({}).find((e) => e.id === 'ltx-video-distilled')!;
    const args = buildArgs(ltx, { prompt: '  a fox in snow ', seconds: 99, aspect: '9:16', seed: 7 });
    expect(args).toEqual(['a fox in snow', expect.any(String), null, null, 704, 480, 'text-to-video', 8, 9, 7, true, 1, true]);
    const cog = listEngines({}).find((e) => e.id === 'cogvideox-2b')!;
    expect(buildArgs(cog, { prompt: 'x'.repeat(5000) })).toEqual(['x'.repeat(1000), 50, 6]);
    expect(clampSeconds(cog.limits, 2)).toBe(6);
    expect(sizeFor(ltx.limits, '16:9')).toEqual({ width: 704, height: 480 });
    expect(sizeFor(ltx.limits, '1:1')).toEqual({ width: 480, height: 480 });
    const seeded = buildArgs(ltx, { prompt: 'p' });
    expect(Number.isInteger(seeded[9])).toBe(true);
  });

  it('public view carries no env names or token values; the token is server-side only', () => {
    const env = { HF_VIDEO_SPACE: 'sister-account/sina-video', HF_VIDEO_TOKEN: FAKE_TOKEN };
    const view = JSON.stringify(listEngines(env).map(publicEngine));
    expect(view).not.toContain(FAKE_TOKEN);
    expect(view).not.toContain('HF_VIDEO_TOKEN');
    expect(view).not.toContain('HF_VIDEO_SPACE');
    const own = listEngines(env).find((e) => e.id === 'sina-own-space')!;
    expect(serverTokenFor(own, env)).toBe(FAKE_TOKEN);
    expect(serverTokenFor(own, {})).toBeUndefined();
  });
});

describe('fallback logic', () => {
  type Behaviour = 'ok' | 'quota' | 'queue' | 'asleep' | 'refused' | 'nofile' | 'boom';
  function factory(behaviours: Record<string, Behaviour>, seen: Array<{ id: string; api: string; token?: string; data: unknown[] }>): ClientFactory {
    return (engine: VideoEngine, token) => ({
      predict: async (api, data) => {
        seen.push({ id: engine.id, api, token, data });
        switch (behaviours[engine.id] || 'boom') {
          case 'ok': return [{ video: { path: '/tmp/gradio/out.mp4' }, subtitles: null }, 42];
          case 'quota': throw new HfSpaceError('HF_SPACE_QUOTA', 'Space error: You have exceeded your ZeroGPU quota', 429, true);
          case 'queue': throw new Error('Queue is full. Please try again later.');
          case 'asleep': throw new HfSpaceError('HF_SPACE_UNAVAILABLE', 'call: Space returned HTTP 503', 503, true);
          case 'refused': throw new HfSpaceError('HF_SPACE_REFUSED', 'Space error: not allowed by safety filter', 400);
          case 'nofile': return [null];
          default: throw new Error('kaboom');
        }
      },
      download: async () => ({ bytes: MP4, contentType: 'application/octet-stream' }),
    });
  }

  it('moves on after quota, queue-full, asleep and bad output, and reports every attempt', async () => {
    const seen: any[] = [];
    const out = await routeVideo({ prompt: 'a fox' }, {
      env: { VIDEO_ROUTER_ENGINES: 'ltx-video-distilled,wan-2.2-ti2v-5b,cogvideox-2b,ltx-2.5' },
      health: null,
      clientFactory: factory({ 'ltx-video-distilled': 'quota', 'wan-2.2-ti2v-5b': 'queue', 'cogvideox-2b': 'nofile', 'ltx-2.5': 'ok' }, seen),
    });
    expect(out.engine.id).toBe('ltx-2.5');
    expect(out.attempts.map((a) => [a.engineId, a.code])).toEqual([
      ['ltx-video-distilled', 'quota'], ['wan-2.2-ti2v-5b', 'queue_full'], ['cogvideox-2b', 'bad_output'], ['ltx-2.5', 'ok'],
    ]);
    expect(out.contentType).toBe('video/mp4');
    expect(out.bytes.equals(MP4)).toBe(true);
    expect(seen.map((s) => s.api)).toEqual(['/text_to_video', '/generate_video', '/generate', '/run']);
  });

  it('stops at a safety refusal instead of trying the prompt elsewhere', async () => {
    const seen: any[] = [];
    await expect(routeVideo({ prompt: 'x y z' }, { env: {}, health: null, clientFactory: factory({ 'ltx-video-distilled': 'refused', 'wan-2.2-ti2v-5b': 'ok' }, seen) }))
      .rejects.toMatchObject({ code: 'VIDEO_REFUSED', statusCode: 400 });
    expect(seen).toHaveLength(1);
  });

  it('all engines busy -> 429 VIDEO_QUOTA; mixed failures -> 503 VIDEO_ALL_ENGINES_FAILED', async () => {
    const quota = { 'ltx-video-distilled': 'quota', 'wan-2.2-ti2v-5b': 'queue', 'cogvideox-2b': 'quota', 'ltx-2.5': 'quota' } as const;
    const err = await routeVideo({ prompt: 'p q r' }, { env: {}, health: null, clientFactory: factory({ ...quota }, []) }).catch((e) => e);
    expect(err).toBeInstanceOf(VideoRouterError);
    expect(err).toMatchObject({ code: 'VIDEO_QUOTA', statusCode: 429 });
    expect(err.attempts).toHaveLength(4);
    await expect(routeVideo({ prompt: 'p q r' }, { env: {}, health: null, clientFactory: factory({ ...quota, 'ltx-2.5': 'boom' }, []) }))
      .rejects.toMatchObject({ code: 'VIDEO_ALL_ENGINES_FAILED', statusCode: 503 });
  });

  it('health check skips a paused or broken Space without calling it', async () => {
    const seen: any[] = [];
    const out = await routeVideo({ prompt: 'a fox' }, {
      env: {},
      health: async (e) => (e.id === 'ltx-video-distilled' ? 'PAUSED' : e.id === 'wan-2.2-ti2v-5b' ? 'RUNTIME_ERROR' : 'RUNNING'),
      clientFactory: factory({ 'cogvideox-2b': 'ok' }, seen),
    });
    expect(out.engine.id).toBe('cogvideox-2b');
    expect(out.attempts.map((a) => a.code)).toEqual(['skipped_down', 'skipped_down', 'ok']);
    expect(seen.map((s) => s.id)).toEqual(['cogvideox-2b']);
  });

  it('a preferred engine is tried first; the collaborator token is used only when set', async () => {
    const seen: any[] = [];
    await routeVideo({ prompt: 'a fox', engineId: 'cogvideox-2b' }, { env: { HF_VIDEO_TOKEN: FAKE_TOKEN }, health: null, clientFactory: factory({ 'cogvideox-2b': 'ok' }, seen) });
    expect(seen).toEqual([expect.objectContaining({ id: 'cogvideox-2b', token: FAKE_TOKEN })]);
    const anon: any[] = [];
    await routeVideo({ prompt: 'a fox' }, { env: {}, health: null, clientFactory: factory({ 'ltx-video-distilled': 'ok' }, anon) });
    expect(anon[0].token).toBeUndefined();
  });

  it('no enabled engine -> 503 VIDEO_NO_ENGINE', async () => {
    await expect(routeVideo({ prompt: 'a fox' }, { env: { VIDEO_ROUTER_ENGINES: 'cogvideox-5b' }, health: null }))
      .rejects.toMatchObject({ code: 'VIDEO_NO_ENGINE', statusCode: 503 });
  });

  it('classifies engine errors and finds the video file in Gradio outputs', () => {
    expect(classifyVideoError(new Error('You have exceeded your ZeroGPU runs limit.'))).toBe('quota');
    expect(classifyVideoError(new Error('Queue is full'))).toBe('queue_full');
    expect(classifyVideoError(new HfSpaceError('HF_SPACE_TIMEOUT', 't', 504, true))).toBe('timeout');
    expect(classifyVideoError(new Error('Space is sleeping'))).toBe('unavailable');
    expect(classifyVideoError(new Error('weird'))).toBe('error');
    expect(pickVideoFile({ video: { path: '/a.mp4' }, subtitles: null })).toEqual({ path: '/a.mp4', url: undefined });
    expect(pickVideoFile({ path: '/b.mp4', url: 'https://x.hf.space/f' })).toEqual({ path: '/b.mp4', url: 'https://x.hf.space/f' });
    expect(pickVideoFile(null)).toBeNull();
  });
});

describe('tickets', () => {
  beforeEach(() => resetTicketsForTest());
  it('bind to the user, expire, and unlock exactly one video', () => {
    const t0 = Date.UTC(2026, 11, 25, 8, 0, 0);
    const { ticket } = issueTicket('u1', true, t0);
    expect(checkTicket(ticket, 'u2', t0)).toEqual({ ok: false, problem: 'VIDEO_TICKET_INVALID' });
    expect(checkTicket(ticket.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')), 'u1', t0)).toEqual({ ok: false, problem: 'VIDEO_TICKET_INVALID' });
    expect(checkTicket(ticket, 'u1', t0 + 16 * 60 * 1000)).toEqual({ ok: false, problem: 'VIDEO_TICKET_EXPIRED' });
    const ok = checkTicket(ticket, 'u1', t0 + 1000);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(spendTicket(ok.claims)).toBe(true);
    expect(checkTicket(ticket, 'u1', t0 + 2000)).toEqual({ ok: false, problem: 'VIDEO_TICKET_USED' });
    expect(checkTicket('garbage', 'u1')).toEqual({ ok: false, problem: 'VIDEO_TICKET_INVALID' });
  });
});

describe('HTTP + ad gate', () => {
  const app = createApp();
  const free = generateToken('vr-free-1', 'vr-free@example.com', 'user');
  const other = generateToken('vr-free-2', 'vr-other@example.com', 'user');
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const FLAGS = ['VIDEO_ROUTER_ENABLED', 'PLUS_GATING_ENABLED', 'VIDEO_AD_GATE_ENABLED', 'VIDEO_AD_GATE_EXEMPT_PLUS', 'ADS_MIN_WATCH_SECONDS', 'ADS_RATE_LIMIT_PER_MINUTE', 'CREDITS_DAILY_FREE', 'HF_VIDEO_SPACE', 'HF_VIDEO_TOKEN', 'VIDEO_ROUTER_RATE_LIMIT_PER_MINUTE'];
  const saved: Record<string, string | undefined> = {};
  let routeSpy: jest.SpyInstance;

  beforeEach(() => {
    for (const k of FLAGS) { saved[k] = process.env[k]; delete process.env[k]; }
    process.env.ADS_MIN_WATCH_SECONDS = '0';
    process.env.ADS_RATE_LIMIT_PER_MINUTE = '1000';
    process.env.CREDITS_DAILY_FREE = '20';
    process.env.VIDEO_ROUTER_RATE_LIMIT_PER_MINUTE = '1000';
    setCreditStore(new MemoryCreditStore());
    resetTicketsForTest();
    routeSpy = jest.spyOn(videoRouter, 'routeVideo').mockResolvedValue({
      engine: { id: 'ltx-video-distilled', name: 'LTX-Video 0.9.8 Distilled', licence: defs[0].licence, spaceId: 'Lightricks/ltx-video-distilled' },
      attempts: [{ engineId: 'wan-2.2-ti2v-5b', engineName: 'Wan', code: 'quota', ms: 5 }, { engineId: 'ltx-video-distilled', engineName: 'LTX', code: 'ok', ms: 9 }],
      bytes: MP4,
      contentType: 'video/mp4',
    });
  });
  afterEach(() => {
    for (const k of FLAGS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    setCreditStore(null);
    jest.restoreAllMocks();
  });

  async function gateToken(t: string): Promise<string> {
    const start = await request(app).post('/api/v1/credits/ads/start').set(auth(t)).send({ provider: 'dev-mock', placement: 'gate:video_generation' });
    expect(start.status).toBe(201);
    const done = await request(app).post('/api/v1/credits/ads/complete').set(auth(t))
      .send({ sessionId: start.body.data.sessionId, nonce: start.body.data.nonce, payload: { mockCompleted: true } });
    expect(done.status).toBe(200);
    return done.body.data.adGateToken;
  }
  const gateOn = () => { process.env.VIDEO_ROUTER_ENABLED = 'true'; process.env.VIDEO_AD_GATE_ENABLED = 'true'; };

  it('is off by default: the engine list says disabled and every action is 404', async () => {
    const list = await request(app).get('/api/v1/video/engines');
    expect(list.status).toBe(200);
    expect(list.body.data).toMatchObject({ enabled: false, engines: [] });
    expect((await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow' })).status).toBe(404);
    expect((await request(app).post('/api/v1/video/ticket').set(auth(free)).send({})).status).toBe(404);
    expect(routeSpy).not.toHaveBeenCalled();
  });

  it('/prompt: auth + flag, returns one English shot prompt (rules fallback without a text model)', async () => {
    expect((await request(app).post('/api/v1/video/prompt').set(auth(free)).send({ prompt: 'a fox' })).status).toBe(404);
    process.env.VIDEO_ROUTER_ENABLED = 'true';
    expect((await request(app).post('/api/v1/video/prompt').send({ prompt: 'a fox' })).status).toBe(401);
    expect((await request(app).post('/api/v1/video/prompt').set(auth(free)).send({ prompt: '' })).status).toBe(400);
    const prev = process.env.VIDEO_PROMPT_LLM_ENABLED;
    process.env.VIDEO_PROMPT_LLM_ENABLED = 'false';
    try {
      const res = await request(app).post('/api/v1/video/prompt').set(auth(free)).send({ prompt: 'a fox in snow', style: 'cinematic' });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ source: 'rules', translated: false });
      expect(res.body.data.prompt).toMatch(/^a fox in snow\. cinematic shot/);
    } finally {
      if (prev === undefined) delete process.env.VIDEO_PROMPT_LLM_ENABLED; else process.env.VIDEO_PROMPT_LLM_ENABLED = prev;
    }
  });

  it('lists engines with licence flags when on, without any token', async () => {
    process.env.VIDEO_ROUTER_ENABLED = 'true';
    process.env.HF_VIDEO_TOKEN = FAKE_TOKEN;
    const res = await request(app).get('/api/v1/video/engines');
    expect(res.body.data.enabled).toBe(true);
    const ids = res.body.data.engines.map((e: any) => e.id);
    expect(ids).toContain('cogvideox-5b');
    expect(res.body.data.engines.find((e: any) => e.id === 'cogvideox-5b')).toMatchObject({ enabled: false, disabledReason: 'licence' });
    expect(JSON.stringify(res.body)).not.toContain(FAKE_TOKEN);
  });

  it('/route: needs auth and the ad; a verified ad unlocks one video; replay is rejected', async () => {
    gateOn();
    expect((await request(app).post('/api/v1/video/route').send({ prompt: 'a fox in snow' })).status).toBe(401);
    const noAd = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow' });
    expect([noAd.status, noAd.body.error.code]).toEqual([403, 'AD_REQUIRED']);
    expect(routeSpy).not.toHaveBeenCalled();

    const token = await gateToken(free);
    expect((await request(app).post('/api/v1/video/route').set(auth(other)).send({ prompt: 'a fox in snow', adGateToken: token })).body.error.code).toBe('AD_GATE_INVALID');
    const ok = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', adGateToken: token, aspect: '9:16', seconds: 4 });
    expect(ok.status).toBe(200);
    expect(ok.body.data.engine.id).toBe('ltx-video-distilled');
    expect(ok.body.data.attempts.map((a: any) => a.code)).toEqual(['quota', 'ok']);
    expect(ok.body.data.video).toMatch(/^data:video\/mp4;base64,/);
    expect(routeSpy).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'a fox in snow', aspect: '9:16', seconds: 4 }), expect.anything());
    const replay = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', adGateToken: token });
    expect([replay.status, replay.body.error.code]).toEqual([409, 'AD_GATE_USED']);
  });

  it('/route: when every engine fails the ad view is given back, so a retry needs no new ad', async () => {
    gateOn();
    routeSpy.mockRejectedValueOnce(new VideoRouterError('VIDEO_QUOTA', 'busy', 429, [{ engineId: 'ltx-video-distilled', engineName: 'LTX', code: 'quota', ms: 1, message: 'internal detail' }]));
    const token = await gateToken(free);
    const failed = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', adGateToken: token });
    expect([failed.status, failed.body.error.code]).toEqual([429, 'VIDEO_QUOTA']);
    expect(failed.body.error.details.attempts).toEqual([{ engineId: 'ltx-video-distilled', engineName: 'LTX', code: 'quota' }]);
    expect(JSON.stringify(failed.body)).not.toContain('internal detail');
    const retry = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', adGateToken: token });
    expect(retry.status).toBe(200);
  });

  it('/ticket consumes the ad once; the ticket unlocks the browser path or one server fallback', async () => {
    gateOn();
    expect((await request(app).post('/api/v1/video/ticket').set(auth(free)).send({})).body.error.code).toBe('AD_REQUIRED');
    const token = await gateToken(free);
    const t = await request(app).post('/api/v1/video/ticket').set(auth(free)).send({ adGateToken: token, engineId: 'cogvideox-2b' });
    expect(t.status).toBe(201);
    expect(t.body.data.adGateConsumed).toBe(true);
    expect(t.body.data.engines[0].id).toBe('cogvideox-2b');
    // the same ad cannot mint a second ticket
    expect((await request(app).post('/api/v1/video/ticket').set(auth(free)).send({ adGateToken: token })).body.error.code).toBe('AD_GATE_USED');
    const ticket = t.body.data.ticket;
    expect((await request(app).post('/api/v1/video/route').set(auth(other)).send({ prompt: 'a fox in snow', ticket })).body.error.code).toBe('VIDEO_TICKET_INVALID');
    // a failed server fallback leaves the ticket usable
    routeSpy.mockRejectedValueOnce(new VideoRouterError('VIDEO_ALL_ENGINES_FAILED', 'no', 503, []));
    expect((await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', ticket })).status).toBe(503);
    expect((await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', ticket })).status).toBe(200);
    const again = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', ticket });
    expect([again.status, again.body.error.code]).toEqual([409, 'VIDEO_TICKET_USED']);
  });

  it('/complete spends the ticket after a browser-made video', async () => {
    gateOn();
    const token = await gateToken(free);
    const ticket = (await request(app).post('/api/v1/video/ticket').set(auth(free)).send({ adGateToken: token })).body.data.ticket;
    expect((await request(app).post('/api/v1/video/complete').set(auth(free)).send({ ticket, engineId: 'ltx-video-distilled' })).status).toBe(200);
    expect((await request(app).post('/api/v1/video/complete').set(auth(free)).send({ ticket })).status).toBe(409);
    expect((await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow', ticket })).body.error.code).toBe('VIDEO_TICKET_USED');
  });

  it('gate off: a ticket and the server route need no ad', async () => {
    process.env.VIDEO_ROUTER_ENABLED = 'true';
    process.env.VIDEO_AD_GATE_ENABLED = 'false';
    const t = await request(app).post('/api/v1/video/ticket').set(auth(free)).send({});
    expect([t.status, t.body.data.adGateConsumed]).toEqual([201, false]);
    expect((await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'a fox in snow' })).status).toBe(200);
  });

  it('validates the request', async () => {
    gateOn();
    const res = await request(app).post('/api/v1/video/route').set(auth(free)).send({ prompt: 'x', aspect: '4:3' });
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
  });
});

/**
 * Production lockdown of the public (SnapDeploy) backend, 2026-12-25:
 *  - Plus gating is always on in production (PLUS_GATING_ENABLED=false ignored);
 *    only PLUS_BETA_OPEN_ACCESS=true reopens the builders.
 *  - /health/detailed is redacted in production unless x-health-token matches.
 *  - Phone sign-in never runs in test mode (devCode) in production.
 *  - A browser origin outside CORS_ORIGIN gets 403, not 500.
 */

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: true, state: 'inline', mode: 'inline' }),
    enqueueJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { getMonetizationConfig, resolvePlusGating } from '../src/monetization/config';
import { isPhoneAuthEnabled, setSmsGateway } from '../src/auth/phone';
import { activePlan } from '../src/monetization/quota';
import { MemoryCreditStore, setCreditStore } from '../src/monetization/store';

const KEYS = ['NODE_ENV', 'PLUS_GATING_ENABLED', 'PLUS_BETA_OPEN_ACCESS', 'VIDEO_AD_GATE_ENABLED', 'HEALTH_DETAILED_TOKEN', 'PHONE_AUTH_ENABLED', 'PHONE_AUTH_MODE', 'OTPY_API_KEY'];
const saved: Record<string, string | undefined> = {};
beforeEach(() => { for (const k of KEYS) saved[k] = process.env[k]; });
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  setSmsGateway(null);
});

describe('Plus gating in production', () => {
  it('is on in production even when PLUS_GATING_ENABLED=false; only PLUS_BETA_OPEN_ACCESS reopens it', () => {
    expect(resolvePlusGating({}, true)).toBe(true);
    expect(resolvePlusGating({ PLUS_GATING_ENABLED: 'false' }, true)).toBe(true);
    expect(resolvePlusGating({ PLUS_BETA_OPEN_ACCESS: 'true' }, true)).toBe(false);
    expect(getMonetizationConfig({ NODE_ENV: 'production' }).plusGatingEnabled).toBe(true);
    // development / test keep the old switch (default off)
    expect(resolvePlusGating({}, false)).toBe(false);
    expect(resolvePlusGating({ PLUS_GATING_ENABLED: 'true' }, false)).toBe(true);
  });

  it('does not force the video ad on in production (no ad network is live there yet)', () => {
    expect(getMonetizationConfig({ NODE_ENV: 'production' }).adGate.enabled).toBe(false);
    expect(getMonetizationConfig({ NODE_ENV: 'production', PLUS_GATING_ENABLED: 'true' }).adGate.enabled).toBe(true);
    expect(getMonetizationConfig({ NODE_ENV: 'production', VIDEO_AD_GATE_ENABLED: 'true' }).adGate.enabled).toBe(true);
  });

  it('the public policy reports the gate as on in production', async () => {
    process.env.NODE_ENV = 'production';
    const res = await request(createApp()).get('/api/v1/plans');
    expect(res.body.data.gatingEnabled).toBe(true);
  });
});

describe('quota lookup when the store is down', () => {
  it('treats the user as having no active plan instead of failing free features (e.g. TTS)', async () => {
    const broken = new MemoryCreditStore();
    (broken as any).getSubscription = async () => { throw new Error('MongooseServerSelectionError'); };
    setCreditStore(broken);
    await expect(activePlan('u1')).resolves.toBeNull();
    setCreditStore(new MemoryCreditStore());
  });
});

describe('/health/detailed in production', () => {
  it('hides database host/db and the provider list without the token', async () => {
    process.env.NODE_ENV = 'production';
    process.env.HEALTH_DETAILED_TOKEN = 'ops-only-health-token-123456';
    const app = createApp();
    const open = await request(app).get('/health/detailed');
    expect(open.body.redacted).toBe(true);
    expect(open.body.providers).toBeUndefined();
    expect(Object.keys(open.body.database).sort()).toEqual(['connected', 'state']);
    expect(open.body.engines).toBeDefined(); // deploy smoke tests read engines
    expect(open.body.queue).toEqual({ mode: 'inline', connected: true });

    const wrong = await request(app).get('/health/detailed').set('x-health-token', 'ops-only-health-token-12345X');
    expect(wrong.body.redacted).toBe(true);
    const full = await request(app).get('/health/detailed').set('x-health-token', 'ops-only-health-token-123456');
    expect(full.body.redacted).toBeUndefined();
    expect(full.body.providers).toBeDefined();
  });

  it('stays redacted when no token is configured', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.HEALTH_DETAILED_TOKEN;
    const res = await request(createApp()).get('/health/detailed').set('x-health-token', '');
    expect(res.body.redacted).toBe(true);
  });
});

describe('phone sign-in test mode', () => {
  it('is refused in production (it would hand out the code)', () => {
    process.env.PHONE_AUTH_ENABLED = 'true';
    delete process.env.OTPY_API_KEY;
    process.env.PHONE_AUTH_MODE = 'test';
    process.env.NODE_ENV = 'production';
    expect(isPhoneAuthEnabled()).toBe(false);
    process.env.NODE_ENV = 'test';
    expect(isPhoneAuthEnabled()).toBe(true);
  });

  it('works in production with a live gateway', () => {
    process.env.PHONE_AUTH_ENABLED = 'true';
    delete process.env.PHONE_AUTH_MODE;
    process.env.NODE_ENV = 'production';
    setSmsGateway({ name: 'fake', kind: 'local', live: true, supportedPrefixes: [], send: async () => ({}) });
    expect(isPhoneAuthEnabled()).toBe(true);
  });

  it('/auth/providers hides phone in production test mode', async () => {
    process.env.PHONE_AUTH_ENABLED = 'true';
    process.env.PHONE_AUTH_MODE = 'test';
    process.env.NODE_ENV = 'production';
    const res = await request(createApp()).get('/api/v1/auth/providers');
    expect(res.body.data.phone).toBeNull();
  });
});

describe('CORS', () => {
  it('answers 403 CORS_ORIGIN_DENIED to an unknown browser origin, and allows listed ones', async () => {
    const app = createApp();
    const bad = await request(app).options('/api/v1/jobs').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(bad.status).toBe(403);
    expect(bad.body.error.code).toBe('CORS_ORIGIN_DENIED');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    const good = await request(app).options('/api/v1/jobs').set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'POST');
    expect(good.status).toBe(204);
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});

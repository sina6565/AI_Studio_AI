/**
 * Release-gate evidence (auth/authz review): every HTTP route the app mounts
 * must reject an anonymous request with 401, except an explicit allowlist of
 * routes that are public on purpose. Adding a new route without
 * authenticateToken fails this test until someone consciously allowlists it.
 */
jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), find: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), find: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
  ContactMessage: { create: jest.fn() },
}));

jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

import request from 'supertest';
import type { Express } from 'express';

type RouteEntry = { method: string; path: string };

// Public on purpose: auth entry points, health probes, catalogues, signed
// preview/file URLs (token in the URL), and provider webhooks that verify a
// signature themselves.
const PUBLIC_ROUTES: string[] = [
  'GET /',
  'GET /health',
  'GET /health/live',
  'GET /health/ready',
  'GET /health/detailed',
  'GET /api/v1/health',
  'GET /api/v1/health/live',
  'GET /api/v1/health/ready',
  'GET /api/v1/health/detailed',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'GET /api/v1/auth/providers',
  'POST /api/v1/auth/google',
  'POST /api/v1/auth/phone/start',
  'POST /api/v1/auth/phone/verify',
  'GET /api/v1/credits/costs',
  'GET /api/v1/credits/policy',
  'GET /api/v1/credits/ads/callback/admob',
  'GET /api/v1/plans',
  // Plus plan prices/quotas and per-build credit prices: public price lists, no user data.
  'GET /api/v1/plans/pricing',
  'GET /api/v1/plans/catalog',
  'GET /api/v1/plans/callback/zarinpal',
  // Telegram channel discount: on/off, percent and channel link (no user data); the bot webhook checks
  // X-Telegram-Bot-Api-Secret-Token itself and answers 404 to anything else.
  'GET /api/v1/telegram/config',
  'POST /api/v1/telegram/webhook',
  'GET /api/v1/game/genres',
  'GET /api/v1/website/options',
  'GET /api/v1/website/directions',
  'GET /api/v1/tts/voices',
  // SINA Video Router: the engine registry (no tokens, no env names) and Space health stages.
  'GET /api/v1/video/engines',
  'GET /api/v1/video/health',
  // SINA Game Library: read-only catalog of public CC0/OFL asset URLs on Hugging Face, no user data.
  'GET /api/v1/game-library',
  'GET /api/v1/game-library/facets',
  'GET /api/v1/game-library/packs',
  'GET /api/v1/game-library/fighters',
  'GET /api/v1/game-library/items/:id',
  // SINA guide: short scoped answers before sign-in, rate-limited, no account data
  'POST /api/v1/guide/ask',
  'POST /api/v1/contact',
  'POST /api/v1/waitlist',
];

// Routes whose URL itself carries the capability (signed token) and are
// checked separately below.
const SIGNED_URL_PREFIXES = [
  '/api/v1/assets3d/file/',
  '/api/v1/game/preview/',
  '/api/v1/website/preview/',
];

function mountPath(layer: any): string {
  const src: string = layer.regexp.source;
  if (layer.regexp.fast_slash) return '';
  const m = src.match(/^\^((?:\\\/[^\\()?*+[\]^$|]+)+)\\\/\?\(\?=\\\/\|\$\)$/);
  if (!m) return '';
  return m[1].replace(/\\\//g, '/');
}

function collect(stack: any[], prefix: string, out: RouteEntry[]): void {
  for (const layer of stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        out.push({ method: method.toUpperCase(), path: (prefix + layer.route.path).replace(/\/+$/, '') || '/' });
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      collect(layer.handle.stack, prefix + mountPath(layer), out);
    }
  }
}

let app: Express;
let routes: RouteEntry[];

beforeAll(() => {
  process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
  process.env.NODE_ENV = 'test';
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createApp } = require('../src/app');
  app = createApp();
  routes = [];
  collect((app as any)._router.stack, '', routes);
});

describe('route authorization inventory', () => {
  it('finds a realistic number of routes (guards against a broken walker)', () => {
    expect(routes.length).toBeGreaterThan(40);
  });

  it('every allowlisted public route still exists (allowlist is not stale)', () => {
    const have = new Set(routes.map((r) => `${r.method} ${r.path}`));
    for (const p of PUBLIC_ROUTES) expect(have.has(p)).toBe(true);
  });

  it('every other route answers 401 to an anonymous request', async () => {
    const publicSet = new Set(PUBLIC_ROUTES);
    const protectedRoutes = routes.filter(
      (r) => !publicSet.has(`${r.method} ${r.path}`) && !SIGNED_URL_PREFIXES.some((p) => r.path.startsWith(p)),
    );
    expect(protectedRoutes.length).toBeGreaterThan(20);
    const failures: string[] = [];
    for (const r of protectedRoutes) {
      const url = r.path.replace(/:[A-Za-z0-9_]+/g, 'x');
      const res = await (request(app) as any)[r.method.toLowerCase()](url).send({});
      if (res.status !== 401) failures.push(`${r.method} ${r.path} -> ${res.status}`);
    }
    expect(failures).toEqual([]);
  });

  it('rejects a malformed bearer token on a protected route', async () => {
    const res = await request(app).get('/api/v1/jobs').set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
  });

  it('signed-URL routes refuse requests without a valid token', async () => {
    const signed = routes.filter((r) => SIGNED_URL_PREFIXES.some((p) => r.path.startsWith(p)) && r.method === 'GET');
    expect(signed.length).toBeGreaterThan(0);
    for (const r of signed) {
      const url = r.path.replace(/:[A-Za-z0-9_]+/g, 'x');
      const res = await request(app).get(url);
      expect([301, 302, 400, 401, 403, 404]).toContain(res.status);
    }
  });
});

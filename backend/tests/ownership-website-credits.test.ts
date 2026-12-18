/**
 * Release-gate evidence (auth/authz review), part 3: website ownership and
 * credits/ad-session scoping. User B with a valid token must not preview,
 * share, edit or download user A's website, nor read A's ad sessions or
 * credit ledger; preview tokens are bound to the job they were minted for.
 */
jest.mock('../src/jobs/JobQueueProcessor', () => ({
  __esModule: true,
  default: {
    getConnectionStatus: () => ({ connected: false, state: 'connecting' }),
    enqueueJob: jest.fn(async () => undefined),
    removeJob: jest.fn(async () => undefined),
    getStats: jest.fn(async () => ({ waiting: 0, active: 0, completed: 0, failed: 0 })),
    close: jest.fn(async () => undefined),
  },
}));

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), find: jest.fn(), countDocuments: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), find: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
}));

jest.mock('../src/monetization/CreditLedger', () => ({
  creditLedger: {
    getBalance: jest.fn(async (userId: string) => ({ userId, balance: 5 })),
    history: jest.fn(async () => []),
  },
}));

jest.mock('../src/monetization/ads/AdRewardService', () => ({
  AdRewardError: class AdRewardError extends Error {},
  adRewardService: {
    getProvider: jest.fn(() => undefined),
    listProviders: jest.fn(() => []),
    listSessions: jest.fn(async () => []),
    getSession: jest.fn(async (userId: string, id: string) => (userId === 'user-A' && id === 'sess-1' ? { id, userId } : null)),
    start: jest.fn(),
    complete: jest.fn(),
  },
}));

import request from 'supertest';
import { createApp } from '../src/app';
import { Job } from '../src/database/models';
import { generateToken } from '../src/api/middleware/auth';
import { creditLedger } from '../src/monetization/CreditLedger';
import { adRewardService } from '../src/monetization/ads/AdRewardService';

const mockJob = Job as unknown as { findById: jest.Mock };
const ledger = creditLedger as unknown as { getBalance: jest.Mock; history: jest.Mock };
const ads = adRewardService as unknown as { listSessions: jest.Mock; getSession: jest.Mock };

const SITE_ID = 'cccccccccccccccccccccccc';
const OTHER_SITE_ID = 'dddddddddddddddddddddddd';
const app = createApp();
const tokenA = generateToken('user-A', 'a@example.com', 'user');
const tokenB = generateToken('user-B', 'b@example.com', 'user');
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

const siteOwnedByA = () => ({
  _id: SITE_ID,
  userId: 'user-A',
  type: 'website_build',
  status: 'completed',
  output: { metadata: { engine: 'website-builder-v2', prompt: 'Private bakery', plan: { pages: [{ id: 'home' }] }, files: {} } },
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('website ownership', () => {
  it.each([
    ['get', 'preview-url', `/api/v1/website/${SITE_ID}/preview-url`],
    ['get', 'source.zip', `/api/v1/website/${SITE_ID}/source.zip`],
    ['post', 'share', `/api/v1/website/${SITE_ID}/share`],
  ])('refuses another user on %s %s', async (method, _name, url) => {
    mockJob.findById.mockResolvedValue(siteOwnedByA());
    const res = await (request(app) as any)[method](url).set(bearer(tokenB));
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('Private bakery');
  });

  it('refuses another user editing the site (no job is created)', async () => {
    mockJob.findById.mockResolvedValue(siteOwnedByA());
    const res = await request(app)
      .post(`/api/v1/website/${SITE_ID}/edit`)
      .set(bearer(tokenB))
      .send({ instruction: 'change the headline' });
    expect(res.status).toBe(403);
    expect((Job as any).create).not.toHaveBeenCalled();
  });

  it('requires a bearer token for the owner-only routes', async () => {
    mockJob.findById.mockResolvedValue(siteOwnedByA());
    const res = await request(app).get(`/api/v1/website/${SITE_ID}/preview-url`);
    expect(res.status).toBe(401);
  });

  it('gives the owner a signed preview url', async () => {
    mockJob.findById.mockResolvedValue(siteOwnedByA());
    const res = await request(app).get(`/api/v1/website/${SITE_ID}/preview-url`).set(bearer(tokenA));
    expect(res.status).toBe(200);
    expect(res.body.data.url).toContain(SITE_ID);
  });

  it('rejects a preview token minted for a different site', async () => {
    mockJob.findById.mockResolvedValue(siteOwnedByA());
    const minted = await request(app).get(`/api/v1/website/${SITE_ID}/preview-url`).set(bearer(tokenA));
    const token = String(minted.body.data.url).split('/').filter(Boolean).slice(-1)[0];
    const res = await request(app).get(`/api/v1/website/preview/${OTHER_SITE_ID}/${token}/index.html`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('PREVIEW_TOKEN_INVALID');
  });

  it('rejects a forged preview token', async () => {
    const res = await request(app).get(`/api/v1/website/preview/${SITE_ID}/forged.token/index.html`);
    expect(res.status).toBe(401);
  });
});

describe('credits scoping', () => {
  it.each([
    ['/api/v1/credits/balance'],
    ['/api/v1/credits/history'],
    ['/api/v1/credits/ads/sessions'],
    ['/api/v1/credits/ads/sessions/sess-1'],
  ])('requires authentication on %s', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(401);
  });

  it('reads balance and history only for the caller id', async () => {
    await request(app).get('/api/v1/credits/balance').set(bearer(tokenB));
    await request(app).get('/api/v1/credits/history').set(bearer(tokenB));
    expect(ledger.getBalance).toHaveBeenCalledWith('user-B');
    expect(ledger.history.mock.calls[0][0]).toBe('user-B');
  });

  it('lists ad sessions only for the caller id', async () => {
    await request(app).get('/api/v1/credits/ads/sessions').set(bearer(tokenB));
    expect(ads.listSessions.mock.calls[0][0]).toBe('user-B');
  });

  it("answers 404 when another user asks for someone else's ad session", async () => {
    const res = await request(app).get('/api/v1/credits/ads/sessions/sess-1').set(bearer(tokenB));
    expect(res.status).toBe(404);
    const own = await request(app).get('/api/v1/credits/ads/sessions/sess-1').set(bearer(tokenA));
    expect(own.status).toBe(200);
  });
});

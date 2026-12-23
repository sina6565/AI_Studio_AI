jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn() },
  User: { findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn() },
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
import { CURRENT_TERMS_VERSION } from '../src/legal/terms';
import { createApp } from '../src/app';
import { User } from '../src/database/models';
import { GoogleAuthError, usernameFromIdentity, verifyGoogleIdToken } from '../src/auth/google';

const mockUser = User as unknown as { findOne: jest.Mock; create: jest.Mock };
const CLIENT = 'test-client.apps.googleusercontent.com';
const TOKEN = 'aaaa.bbbb.cccc-dddd_eeee';

function tokeninfo(overrides: Record<string, unknown> = {}) {
  return {
    aud: CLIENT, iss: 'https://accounts.google.com', exp: String(Math.floor(Date.now() / 1000) + 600),
    sub: 'google-sub-1', email: 'Sina@Example.com', email_verified: 'true', name: 'Sina', ...overrides,
  };
}

function fakeFetch(body: unknown, ok = true) {
  return jest.fn(async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
}

describe('Google sign-in — token verification', () => {
  const previous = process.env.GOOGLE_OAUTH_CLIENT_ID;
  beforeEach(() => { process.env.GOOGLE_OAUTH_CLIENT_ID = `${CLIENT}, other-client`; });
  afterAll(() => { process.env.GOOGLE_OAUTH_CLIENT_ID = previous; });

  it('accepts a valid token for our client id', async () => {
    const identity = await verifyGoogleIdToken(TOKEN, fakeFetch(tokeninfo()));
    expect(identity).toMatchObject({ sub: 'google-sub-1', email: 'sina@example.com', emailVerified: true });
  });

  it.each([
    ['another audience', { aud: 'someone-else' }],
    ['a foreign issuer', { iss: 'https://evil.test' }],
    ['an expired token', { exp: '1000' }],
    ['an unverified email', { email_verified: 'false' }],
  ])('rejects %s', async (_label, override) => {
    await expect(verifyGoogleIdToken(TOKEN, fakeFetch(tokeninfo(override)))).rejects.toBeInstanceOf(GoogleAuthError);
  });

  it('rejects malformed tokens without calling Google, and Google refusals', async () => {
    const fetchSpy = fakeFetch(tokeninfo());
    await expect(verifyGoogleIdToken('not a jwt', fetchSpy)).rejects.toThrow('Malformed');
    expect(fetchSpy).not.toHaveBeenCalled();
    await expect(verifyGoogleIdToken(TOKEN, fakeFetch({}, false))).rejects.toThrow('rejected');
  });

  it('is off without a client id', async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = '';
    await expect(verifyGoogleIdToken(TOKEN, fakeFetch(tokeninfo()))).rejects.toThrow('not configured');
  });

  it('derives a valid username', () => {
    const name = usernameFromIdentity({ email: 'a@x.com' }, 'abc123');
    expect(name).toBe('auser-abc123');
    expect(name.length).toBeGreaterThanOrEqual(3);
    expect(usernameFromIdentity({ email: `${'x'.repeat(80)}@x.com` }, 'f00').length).toBeLessThanOrEqual(50);
  });
});

describe('Google sign-in — routes', () => {
  const app = createApp();
  const previous = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const realFetch = global.fetch;
  afterAll(() => { process.env.GOOGLE_OAUTH_CLIENT_ID = previous; global.fetch = realFetch; });
  beforeEach(() => { jest.clearAllMocks(); });

  it('reports providers (google off by default, phone not offered)', async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = '';
    const off = await request(app).get('/api/v1/auth/providers');
    expect(off.body.data).toEqual({ email: true, google: null, phone: null });
    process.env.GOOGLE_OAUTH_CLIENT_ID = CLIENT;
    const on = await request(app).get('/api/v1/auth/providers');
    expect(on.body.data.google).toEqual({ clientId: CLIENT });
  });

  it('returns 503 when Google sign-in is not configured', async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = '';
    const response = await request(app).post('/api/v1/auth/google').send({ credential: TOKEN + 'xxxxxxxx' });
    expect(response.status).toBe(503);
  });

  it('creates a new user on first Google sign-in and returns a session token', async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = CLIENT;
    global.fetch = fakeFetch(tokeninfo());
    mockUser.findOne.mockResolvedValue(null);
    mockUser.create.mockImplementation(async (doc: any) => ({ ...doc, _id: { toString: () => 'u-new' }, role: 'user', save: jest.fn() }));
    const refused = await request(app).post('/api/v1/auth/google').send({ credential: TOKEN + 'xxxxxxxx' });
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe('TERMS_REQUIRED');
    expect(mockUser.create).not.toHaveBeenCalled();
    const response = await request(app).post('/api/v1/auth/google').send({ credential: TOKEN + 'xxxxxxxx', acceptTerms: true });
    expect(response.status).toBe(201);
    expect(response.body.data.created).toBe(true);
    expect(response.body.data.token).toEqual(expect.any(String));
    expect(mockUser.create).toHaveBeenCalledWith(expect.objectContaining({
      email: 'sina@example.com', googleId: 'google-sub-1', acceptedTermsVersion: CURRENT_TERMS_VERSION, termsAcceptedAt: expect.any(Date),
    }));
  });

  it('links an existing email account and refuses a different Google account', async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = CLIENT;
    global.fetch = fakeFetch(tokeninfo());
    const existing: any = { _id: { toString: () => 'u1' }, email: 'sina@example.com', username: 'sina', role: 'user', save: jest.fn() };
    mockUser.findOne.mockResolvedValue(existing);
    const linked = await request(app).post('/api/v1/auth/google').send({ credential: TOKEN + 'xxxxxxxx' });
    expect(linked.status).toBe(200);
    expect(existing.googleId).toBe('google-sub-1');
    mockUser.findOne.mockResolvedValue({ ...existing, googleId: 'another-sub' });
    const conflict = await request(app).post('/api/v1/auth/google').send({ credential: TOKEN + 'xxxxxxxx' });
    expect(conflict.status).toBe(409);
  });

  it('rejects a token Google does not accept', async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = CLIENT;
    global.fetch = fakeFetch(tokeninfo({ aud: 'other' }));
    const response = await request(app).post('/api/v1/auth/google').send({ credential: TOKEN + 'xxxxxxxx' });
    expect(response.status).toBe(401);
  });
});

jest.mock('../src/database/models', () => ({
  Job: { findById: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
  Project: { findOne: jest.fn(), updateOne: jest.fn(), deleteMany: jest.fn() },
  Content: { deleteMany: jest.fn() },
  User: {
    findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), exists: jest.fn(),
    countDocuments: jest.fn(), updateOne: jest.fn(), updateMany: jest.fn(), find: jest.fn(),
  },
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
import { createApp } from '../src/app';
import { User } from '../src/database/models';
import { canonicalEmail, isDisposableEmail, DISPOSABLE_LIST_INFO } from '../src/auth/antiAbuse/email';
import { hashDeviceId, isValidDeviceId, requestDeviceHash } from '../src/auth/antiAbuse/device';
import { afterSignup, beforeSignup } from '../src/auth/antiAbuse/signupGuard';
import { freeCreditsRequirePhone, freeGrantAllowed, setPhoneVerifiedChecker } from '../src/auth/antiAbuse/freeCredits';
import { resetPhoneOtpStore, startPhoneOtp } from '../src/auth/phone';
import { CreditLedger } from '../src/monetization/CreditLedger';
import { setCreditStore, MemoryCreditStore } from '../src/monetization/store';
import { generateToken } from '../src/api/middleware/auth';

const U = User as unknown as Record<string, jest.Mock>;
const DEVICE = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const env = { ...process.env };
let infoSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  resetPhoneOtpStore();
  process.env = { ...env, BCRYPT_ROUNDS: '4' };
  for (const k of ['PHONE_AUTH_ENABLED', 'PHONE_AUTH_MODE', 'OTPY_API_KEY', 'FREE_CREDITS_REQUIRE_PHONE', 'MAX_ACCOUNTS_PER_DEVICE', 'SIGNUP_PER_IP_DAILY', 'SIGNUP_PER_DEVICE_DAILY', 'BLOCK_DISPOSABLE_EMAIL']) delete process.env[k];
  U.exists.mockResolvedValue(null);
  U.countDocuments.mockResolvedValue(0);
  U.updateOne.mockResolvedValue({});
  U.updateMany.mockResolvedValue({});
  U.find.mockReturnValue({ select: () => ({ limit: () => ({ lean: async () => [] }) }) });
  U.create.mockImplementation(async (doc: any) => ({ ...doc, _id: { toString: () => 'u-new' }, role: 'user', save: jest.fn() }));
  infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(() => infoSpy.mockRestore());
afterAll(() => { process.env = env; setPhoneVerifiedChecker(null); });

describe('email normalisation', () => {
  it('maps Gmail dots, +tags and googlemail to one inbox', () => {
    expect(canonicalEmail('  J.O.H.N+promo@GMail.com ')).toBe('john@gmail.com');
    expect(canonicalEmail('john@googlemail.com')).toBe('john@gmail.com');
    expect(canonicalEmail('sara+x@outlook.com')).toBe('sara@outlook.com');
    // Other domains keep dots and plus (they may be different inboxes).
    expect(canonicalEmail('a.b+c@example.com')).toBe('a.b+c@example.com');
    expect(canonicalEmail('nope')).toBeNull();
  });

  it('blocks disposable domains and their subdomains (CC0 list)', () => {
    expect(DISPOSABLE_LIST_INFO.license).toBe('CC0-1.0');
    expect(DISPOSABLE_LIST_INFO.count).toBeGreaterThan(1000);
    expect(isDisposableEmail('x@mailinator.com')).toBe(true);
    expect(isDisposableEmail('x@sub.mailinator.com')).toBe(true);
    expect(isDisposableEmail('x@gmail.com')).toBe(false);
    process.env.BLOCK_DISPOSABLE_EMAIL = 'false';
    expect(isDisposableEmail('x@mailinator.com')).toBe(false);
  });
});

describe('device id', () => {
  it('stores only a keyed hash and ignores malformed ids', () => {
    expect(isValidDeviceId(DEVICE)).toBe(true);
    expect(isValidDeviceId('short')).toBe(false);
    const h = hashDeviceId(DEVICE);
    expect(h).toMatch(/^[a-f0-9]{64}$/);
    expect(h).not.toContain(DEVICE);
    expect(requestDeviceHash({ header: () => DEVICE })).toBe(h);
    expect(requestDeviceHash({ header: () => '<script>' })).toBeUndefined();
  });
});

describe('sign-up guard', () => {
  it('caps accounts per device (default 2)', async () => {
    U.countDocuments.mockResolvedValue(2);
    await expect(beforeSignup({ deviceHash: 'h' })).rejects.toMatchObject({ code: 'DEVICE_ACCOUNT_LIMIT', statusCode: 403 });
    U.countDocuments.mockResolvedValue(1);
    await expect(beforeSignup({ deviceHash: 'h' })).resolves.toBeUndefined();
  });

  it('rate-limits sign-ups per IP and per device per day', async () => {
    process.env.SIGNUP_PER_IP_DAILY = '2';
    process.env.SIGNUP_PER_DEVICE_DAILY = '1';
    await afterSignup('u1', { ip: '1.1.1.1', deviceHash: 'd1' });
    await expect(beforeSignup({ ip: '1.1.1.1', deviceHash: 'd2' })).resolves.toBeUndefined();
    await expect(beforeSignup({ ip: '1.1.1.2', deviceHash: 'd1' })).rejects.toMatchObject({ code: 'SIGNUP_RATE_LIMITED' });
    await afterSignup('u2', { ip: '1.1.1.1' });
    await expect(beforeSignup({ ip: '1.1.1.1' })).rejects.toMatchObject({ code: 'SIGNUP_RATE_LIMITED' });
  });

  it('flags (never deletes) accounts that share a device', async () => {
    U.find.mockReturnValue({ select: () => ({ limit: () => ({ lean: async () => [{ _id: 'u-old' }] }) }) });
    await afterSignup('u-new', { deviceHash: 'dev' });
    expect(U.updateOne).toHaveBeenCalledWith({ _id: 'u-new', deviceHashes: { $ne: 'dev' } }, expect.objectContaining({ $push: expect.any(Object) }));
    const [filter, update] = U.updateMany.mock.calls[0];
    expect(filter._id.$in).toEqual(['u-new', 'u-old']);
    expect(update.$set).toEqual({ abuseReviewStatus: 'pending' });
    expect(update.$push.abuseFlags.$each[0]).toMatchObject({ reason: 'shared_device', relatedUserIds: ['u-new', 'u-old'] });
  });
});

describe('POST /auth/register with anti-abuse', () => {
  const form = { username: 'newuser', password: 'Str0ngPassw0rd!', acceptTerms: true };

  it('refuses disposable email', async () => {
    const res = await request(createApp()).post('/api/v1/auth/register').send({ ...form, email: 'temp@mailinator.com' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('DISPOSABLE_EMAIL');
    expect(U.create).not.toHaveBeenCalled();
  });

  it('stores the canonical email and checks it for duplicates', async () => {
    const res = await request(createApp()).post('/api/v1/auth/register').set('X-Device-Id', DEVICE).send({ ...form, email: 'J.ohn+x@gmail.com' });
    expect(res.status).toBe(201);
    expect(U.exists.mock.calls[0][0].$or).toEqual(expect.arrayContaining([{ emailCanonical: 'john@gmail.com' }]));
    expect(U.create.mock.calls[0][0]).toMatchObject({ email: 'j.ohn+x@gmail.com', emailCanonical: 'john@gmail.com' });
    expect(JSON.stringify(U.create.mock.calls[0][0])).not.toContain(DEVICE);
    U.exists.mockResolvedValue({ _id: 'other' });
    const dup = await request(createApp()).post('/api/v1/auth/register').send({ ...form, username: 'other', email: 'john@gmail.com' });
    expect(dup.status).toBe(409);
  });

  it('refuses a third account on the same device', async () => {
    U.countDocuments.mockResolvedValue(2);
    const res = await request(createApp()).post('/api/v1/auth/register').set('X-Device-Id', DEVICE).send({ ...form, email: 'a@example.com' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('DEVICE_ACCOUNT_LIMIT');
  });

  it('maps a duplicate-key race to 409', async () => {
    U.create.mockRejectedValueOnce(Object.assign(new Error('E11000'), { code: 11000 }));
    const res = await request(createApp()).post('/api/v1/auth/register').send({ ...form, email: 'race@example.com' });
    expect(res.status).toBe(409);
  });
});

describe('phone: one account per number', () => {
  const token = generateToken('u-email', 'e@example.com', 'user');

  it('refuses to link a number that belongs to another account', async () => {
    process.env.PHONE_AUTH_ENABLED = 'true';
    U.findOne.mockResolvedValue({ _id: { toString: () => 'u-other' } });
    const res = await request(createApp()).post('/api/v1/auth/phone/link/start').set('Authorization', `Bearer ${token}`).send({ phone: '۰۹۱۲۳۴۵۶۷۸۹' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PHONE_IN_USE');
    expect(U.findOne).toHaveBeenCalledWith({ phone: '+989123456789' });
  });

  it('links a free number after the code is verified', async () => {
    process.env.PHONE_AUTH_ENABLED = 'true';
    U.findOne.mockResolvedValue(null);
    const saved = { _id: { toString: () => 'u-email' }, email: 'e@example.com', username: 'e', role: 'user', save: jest.fn() } as any;
    U.findById.mockResolvedValue(saved);
    const app = createApp();
    const start = await request(app).post('/api/v1/auth/phone/link/start').set('Authorization', `Bearer ${token}`).send({ phone: '+98 912 345 6789' });
    expect(start.status).toBe(200);
    const ok = await request(app).post('/api/v1/auth/phone/link/verify').set('Authorization', `Bearer ${token}`).send({ phone: '09123456789', code: start.body.data.devCode });
    expect(ok.status).toBe(200);
    expect(saved).toMatchObject({ phone: '+989123456789', isPhoneVerified: true });
  });

  it('limits OTP requests per device', async () => {
    process.env.PHONE_AUTH_ENABLED = 'true';
    process.env.PHONE_OTP_PER_DEVICE_DAILY = '1';
    await startPhoneOtp('09120000001', 0, { deviceHash: 'dev' });
    await expect(startPhoneOtp('09120000002', 0, { deviceHash: 'dev' })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    delete process.env.PHONE_OTP_PER_DEVICE_DAILY;
  });
});

describe('free credits need a verified phone', () => {
  it('is on with live phone sign-in, off in test mode, and overridable', () => {
    expect(freeCreditsRequirePhone()).toBe(false);
    process.env.PHONE_AUTH_ENABLED = 'true';
    expect(freeCreditsRequirePhone()).toBe(false); // test mode: anyone could "verify"
    process.env.OTPY_API_KEY = 'otpy_x';
    expect(freeCreditsRequirePhone()).toBe(true);
    process.env.FREE_CREDITS_REQUIRE_PHONE = 'false';
    expect(freeCreditsRequirePhone()).toBe(false);
  });

  it('withholds the daily free grant until the phone is verified', async () => {
    setCreditStore(new MemoryCreditStore());
    process.env.FREE_CREDITS_REQUIRE_PHONE = 'true';
    const verified = new Set<string>(['phone-user']);
    setPhoneVerifiedChecker(async (id) => verified.has(id));
    const ledger = new CreditLedger();
    expect(await ledger.applyDailyGrant('email-only')).toBe(0);
    const view = await ledger.getBalance('email-only');
    expect(view.balance).toBe(0);
    expect(view.dailyGrant).toMatchObject({ requiresVerifiedPhone: true, eligible: false });
    expect(await ledger.applyDailyGrant('phone-user')).toBeGreaterThan(0);
    expect(await freeGrantAllowed('phone-user')).toBe(true);
    setPhoneVerifiedChecker(async () => { throw new Error('db down'); });
    expect(await freeGrantAllowed('phone-user')).toBe(false);
    setCreditStore(null);
  });
});

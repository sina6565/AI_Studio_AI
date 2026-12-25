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
import { createApp } from '../src/app';
import { User } from '../src/database/models';
import {
  OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS, PhoneAuthError, normalizePhone, phonePlaceholderEmail,
  resetPhoneOtpStore, setSmsSender, startPhoneOtp, toLatinDigits, verifyPhoneOtp,
} from '../src/auth/phone';

const mockUser = User as unknown as { findOne: jest.Mock; create: jest.Mock };
const env = { ...process.env };
let logSpy: jest.SpyInstance;

beforeEach(() => {
  resetPhoneOtpStore();
  setSmsSender(null);
  process.env.PHONE_AUTH_ENABLED = 'true';
  delete process.env.PHONE_AUTH_MODE;
  delete process.env.OTPY_API_KEY;
  logSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(() => logSpy.mockRestore());
afterAll(() => { process.env = env; });

describe('phone numbers', () => {
  it('normalises to E.164, including Iranian local numbers and Persian digits', () => {
    expect(normalizePhone('09123456789')).toBe('+989123456789');
    expect(normalizePhone('۰۹۱۲۳۴۵۶۷۸۹')).toBe('+989123456789');
    expect(normalizePhone('+98 912 345 6789')).toBe('+989123456789');
    expect(normalizePhone('00989123456789')).toBe('+989123456789');
    expect(normalizePhone('+1 (415) 555-0100')).toBe('+14155550100');
    expect(toLatinDigits('٠١٢۳')).toBe('0123');
  });

  it.each(['', 'abc', '12345', '+98212345678', '+0123456789', '0912345'])('rejects %p', (bad) => {
    expect(normalizePhone(bad)).toBeNull();
  });

  it('gives phone accounts a non-deliverable placeholder email', () => {
    expect(phonePlaceholderEmail('+989123456789')).toBe('phone-989123456789@phone.sina-ai.invalid');
  });
});

describe('one-time codes (test mode)', () => {
  it('is off unless PHONE_AUTH_ENABLED=true', async () => {
    process.env.PHONE_AUTH_ENABLED = '';
    await expect(startPhoneOtp('09123456789')).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
  });

  it('issues a 6-digit code in test mode and accepts it exactly once', async () => {
    const r = await startPhoneOtp('09123456789', 1000);
    expect(r.devCode).toMatch(/^\d{6}$/);
    expect(r.phone).toBe('+989123456789');
    await expect(verifyPhoneOtp('+989123456789', r.devCode!, 2000)).resolves.toBe('+989123456789');
    await expect(verifyPhoneOtp('+989123456789', r.devCode!, 3000)).rejects.toBeInstanceOf(PhoneAuthError);
  });

  it('accepts the code typed in Persian digits', async () => {
    const r = await startPhoneOtp('09123456789', 0);
    const fa = r.devCode!.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    await expect(verifyPhoneOtp('09123456789', fa, 10)).resolves.toBe('+989123456789');
  });

  it('expires codes, limits resends and locks after too many wrong tries', async () => {
    const r = await startPhoneOtp('09123456789', 0);
    await expect(startPhoneOtp('09123456789', OTP_RESEND_MS - 1)).rejects.toMatchObject({ code: 'TOO_SOON' });
    await expect(verifyPhoneOtp('09123456789', r.devCode!, OTP_TTL_MS + 1)).rejects.toMatchObject({ code: 'EXPIRED' });

    const r2 = await startPhoneOtp('09123456789', OTP_TTL_MS + 10);
    const wrong = r2.devCode === '000000' ? '111111' : '000000';
    for (let i = 1; i < OTP_MAX_ATTEMPTS; i += 1) {
      await expect(verifyPhoneOtp('09123456789', wrong, OTP_TTL_MS + 20)).rejects.toMatchObject({ code: 'WRONG_CODE' });
    }
    await expect(verifyPhoneOtp('09123456789', wrong, OTP_TTL_MS + 20)).rejects.toMatchObject({ code: 'LOCKED' });
    // locked: even the right code no longer works
    await expect(verifyPhoneOtp('09123456789', r2.devCode!, OTP_TTL_MS + 30)).rejects.toMatchObject({ code: 'NO_CODE' });
  });

  it('live mode needs a gateway, and then never returns the code', async () => {
    process.env.PHONE_AUTH_MODE = 'live';
    await expect(startPhoneOtp('09123456789')).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    const send = jest.fn(async () => undefined);
    setSmsSender({ send });
    const r = await startPhoneOtp('09123456789');
    expect(r.devCode).toBeUndefined();
    expect(send).toHaveBeenCalledWith('+989123456789', expect.stringMatching(/\d{6}/));
  });
});

describe('phone sign-in routes', () => {
  beforeEach(() => jest.clearAllMocks());

  it('advertises phone sign-in only when enabled', async () => {
    const app = createApp();
    expect((await request(app).get('/api/v1/auth/providers')).body.data.phone).toEqual({ mode: 'test' });
    process.env.PHONE_AUTH_ENABLED = 'false';
    expect((await request(app).get('/api/v1/auth/providers')).body.data.phone).toBeNull();
    const off = await request(app).post('/api/v1/auth/phone/start').send({ phone: '09123456789', acceptTerms: true });
    expect(off.status).toBe(503);
  });

  it('requires the Privacy Policy and Terms checkbox and a valid number', async () => {
    const app = createApp();
    const noTerms = await request(app).post('/api/v1/auth/phone/start').send({ phone: '09123456789' });
    expect(noTerms.status).toBe(400);
    const badPhone = await request(app).post('/api/v1/auth/phone/start').send({ phone: '123456', acceptTerms: true });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error.code).toBe('INVALID_PHONE');
  });

  it('signs up a new number, then signs it in again', async () => {
    const app = createApp();
    const start = await request(app).post('/api/v1/auth/phone/start').send({ phone: '09123456789', acceptTerms: true });
    expect(start.status).toBe(200);
    expect(start.body.data).toMatchObject({ phone: '+989123456789', mode: 'test', expiresInSeconds: 300 });
    const code = start.body.data.devCode as string;

    const wrong = await request(app).post('/api/v1/auth/phone/verify').send({ phone: '09123456789', code: code === '000000' ? '111111' : '000000', acceptTerms: true });
    expect(wrong.status).toBe(401);

    const saved = { _id: { toString: () => 'u-phone' }, email: phonePlaceholderEmail('+989123456789'), username: 'sina-6789-abc', role: 'user', preferences: {}, save: jest.fn() };
    mockUser.findOne.mockResolvedValueOnce(null);
    mockUser.create.mockResolvedValueOnce(saved);
    const ok = await request(app).post('/api/v1/auth/phone/verify').send({ phone: '09123456789', code, acceptTerms: true });
    expect(ok.status).toBe(201);
    expect(ok.body.data.created).toBe(true);
    expect(ok.body.data.token).toEqual(expect.any(String));
    expect(ok.body.data.user.phone).toBe('+989123456789');
    expect(mockUser.create).toHaveBeenCalledWith(expect.objectContaining({
      phone: '+989123456789', isPhoneVerified: true, termsAcceptedAt: expect.any(Date), email: 'phone-989123456789@phone.sina-ai.invalid',
    }));
    expect(mockUser.findOne).toHaveBeenCalledWith({ phone: '+989123456789' });
  });

  it('signs in an existing phone user without creating another account', async () => {
    const app = createApp();
    const start = await request(app).post('/api/v1/auth/phone/start').send({ phone: '+14155550100', acceptTerms: true });
    const existing = { _id: { toString: () => 'u-1' }, email: 'x@y.z', username: 'old', role: 'user', preferences: {}, save: jest.fn() };
    mockUser.findOne.mockResolvedValueOnce(existing);
    const ok = await request(app).post('/api/v1/auth/phone/verify').send({ phone: '+14155550100', code: start.body.data.devCode, acceptTerms: true });
    expect(ok.status).toBe(200);
    expect(ok.body.data.created).toBe(false);
    expect(mockUser.create).not.toHaveBeenCalled();
    expect(existing.save).toHaveBeenCalled();
  });
});

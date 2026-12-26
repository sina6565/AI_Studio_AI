/**
 * OTPy SMS gateway + phone OTP limits. All HTTP is mocked: no request leaves the test.
 */
import { OtpyProvider, otpyFromEnv, toOtpyPhone } from '../src/auth/sms/OtpyProvider';
import { SmsGatewayError } from '../src/auth/sms/SmsGateway';
import {
  activeSmsGateway, phoneAuthMode, resetPhoneOtpStore, setSmsGateway, startPhoneOtp, tehranDay, verifyPhoneOtp,
} from '../src/auth/phone';
import { MemoryOtpStore, RedisOtpStore, setOtpStore } from '../src/auth/otpStore';

type Reply = { status: number; body: unknown; headers?: Record<string, string> };
function mockFetch(...replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init: init || {} });
    const r = replies.length > 1 ? replies.shift()! : replies[0];
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers || {}) } });
  });
  return { fn, calls };
}

const env = { ...process.env };
let infoSpy: jest.SpyInstance;
let warnSpy: jest.SpyInstance;
beforeEach(() => {
  resetPhoneOtpStore();
  process.env = { ...env, PHONE_AUTH_ENABLED: 'true' };
  delete process.env.PHONE_AUTH_MODE;
  delete process.env.OTPY_API_KEY;
  for (const k of Object.keys(process.env)) if (k.startsWith('PHONE_OTP_')) delete process.env[k];
  infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { infoSpy.mockRestore(); warnSpy.mockRestore(); });
afterAll(() => { process.env = env; });

describe('OtpyProvider (REST, mocked)', () => {
  it('sends to POST /v1/otp/send with the Bearer key and the 09… number', async () => {
    const { fn, calls } = mockFetch({ status: 200, body: { request_id: 'req_1', ttl_seconds: 120, free: true } });
    const otpy = new OtpyProvider({ apiKey: 'otpy_test', fetchImpl: fn });
    await expect(otpy.send('+989123456789')).resolves.toEqual({ requestId: 'req_1', ttlSeconds: 120, free: true });
    expect(calls[0].url).toBe('https://api.otpy.ir/v1/otp/send');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer otpy_test');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ phone: '09123456789' });
  });

  it('verifies with POST /v1/otp/verify and reads the boolean verdict only', async () => {
    const { fn, calls } = mockFetch({ status: 200, body: { verified: true } }, { status: 200, body: { verified: false } });
    const otpy = new OtpyProvider({ apiKey: 'k', fetchImpl: fn, baseUrl: 'https://example.test/' });
    await expect(otpy.verify('+989123456789', '012345')).resolves.toBe(true);
    await expect(otpy.verify('+989123456789', '111111')).resolves.toBe(false);
    expect(calls[0].url).toBe('https://example.test/v1/otp/verify');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ phone: '09123456789', code: '012345' });
  });

  it('maps OTPy errors: 402 / daily_limit -> quota, rate_limited -> rate, unauthorized -> auth', async () => {
    const make = (r: Reply) => new OtpyProvider({ apiKey: 'k', fetchImpl: mockFetch(r).fn });
    await expect(make({ status: 402, body: { error: 'insufficient_balance' } }).send('+989123456789')).rejects.toMatchObject({ code: 'GATEWAY_QUOTA' });
    await expect(make({ status: 429, body: { error: 'daily_limit' } }).send('+989123456789')).rejects.toMatchObject({ code: 'GATEWAY_QUOTA' });
    await expect(make({ status: 429, body: { error: 'rate_limited', retry_in: 42 } }).send('+989123456789')).rejects.toMatchObject({ code: 'GATEWAY_RATE_LIMITED', retryAfterMs: 42000 });
    await expect(make({ status: 401, body: { error: 'unauthorized' } }).send('+989123456789')).rejects.toMatchObject({ code: 'GATEWAY_AUTH' });
    await expect(make({ status: 500, body: {} }).send('+989123456789')).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' });
    await expect(make({ status: 200, body: { nope: 1 } }).verify('+989123456789', '123456')).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' });
  });

  it('turns network failures into GATEWAY_UNAVAILABLE without leaking the key', async () => {
    const otpy = new OtpyProvider({ apiKey: 'otpy_secret', fetchImpl: jest.fn(async () => { throw new Error('ECONNRESET otpy_secret'); }) });
    const error = await otpy.send('+989123456789').catch((e) => e);
    expect(error).toBeInstanceOf(SmsGatewayError);
    expect(error.code).toBe('GATEWAY_UNAVAILABLE');
    expect(String(error.message)).not.toContain('otpy_secret');
  });

  it('only accepts Iranian mobiles and is built from OTPY_API_KEY', async () => {
    expect(toOtpyPhone('+989123456789')).toBe('09123456789');
    expect(toOtpyPhone('+14155550100')).toBeNull();
    const { fn } = mockFetch({ status: 200, body: {} });
    await expect(new OtpyProvider({ apiKey: 'k', fetchImpl: fn }).send('+14155550100')).rejects.toMatchObject({ code: 'GATEWAY_BAD_PHONE' });
    expect(fn).not.toHaveBeenCalled();
    expect(otpyFromEnv({})).toBeNull();
    expect(otpyFromEnv({ OTPY_API_KEY: ' otpy_x ' })).toBeInstanceOf(OtpyProvider);
    expect(() => new OtpyProvider({ apiKey: '' })).toThrow();
  });
});

describe('gateway selection', () => {
  it('falls back to the console/test gateway when OTPY_API_KEY is missing', () => {
    expect(phoneAuthMode()).toBe('test');
    expect(activeSmsGateway()?.name).toBe('console');
  });

  it('uses OTPy (live) when the key is set, unless PHONE_AUTH_MODE=test', () => {
    process.env.OTPY_API_KEY = 'otpy_x';
    expect(phoneAuthMode()).toBe('live');
    expect(activeSmsGateway()?.name).toBe('otpy');
    process.env.PHONE_AUTH_MODE = 'test';
    expect(activeSmsGateway()?.name).toBe('console');
  });
});

describe('phone OTP through a managed gateway', () => {
  function useOtpy(...replies: Reply[]) {
    const mock = mockFetch(...replies);
    setSmsGateway(new OtpyProvider({ apiKey: 'k', fetchImpl: mock.fn }));
    return mock;
  }

  it('sends, never returns a code, and verifies through OTPy once', async () => {
    const { calls } = useOtpy(
      { status: 200, body: { request_id: 'r', ttl_seconds: 120, free: true } },
      { status: 200, body: { verified: true } },
    );
    const sent = await startPhoneOtp('09123456789', 0, { ip: '1.2.3.4' });
    expect(sent).toEqual({ phone: '+989123456789', expiresInMs: 120000 });
    await expect(verifyPhoneOtp('09123456789', '۱۲۳۴۵۶', 1000)).resolves.toBe('+989123456789');
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ phone: '09123456789', code: '123456' });
    await expect(verifyPhoneOtp('09123456789', '123456', 2000)).rejects.toMatchObject({ code: 'NO_CODE' });
  });

  it('rejects non-Iranian numbers before any HTTP call', async () => {
    const { fn } = useOtpy({ status: 200, body: {} });
    await expect(startPhoneOtp('+14155550100', 0)).rejects.toMatchObject({ code: 'UNSUPPORTED_PHONE' });
    expect(fn).not.toHaveBeenCalled();
  });

  it('counts wrong codes locally and locks after 5', async () => {
    useOtpy({ status: 200, body: { ttl_seconds: 300 } }, { status: 200, body: { verified: false } });
    await startPhoneOtp('09123456789', 0);
    for (let i = 0; i < 4; i += 1) await expect(verifyPhoneOtp('09123456789', '000000', 10)).rejects.toMatchObject({ code: 'WRONG_CODE' });
    await expect(verifyPhoneOtp('09123456789', '000000', 10)).rejects.toMatchObject({ code: 'LOCKED' });
  });

  it('a gateway outage on verify is not counted as a wrong try', async () => {
    useOtpy({ status: 200, body: {} }, { status: 503, body: {} }, { status: 200, body: { verified: true } });
    await startPhoneOtp('09123456789', 0);
    await expect(verifyPhoneOtp('09123456789', '123456', 10)).rejects.toMatchObject({ code: 'SMS_UNAVAILABLE' });
    await expect(verifyPhoneOtp('09123456789', '123456', 20)).resolves.toBe('+989123456789');
  });

  it('stops sending for the day once OTPy reports the free quota is used up (402)', async () => {
    const { fn } = useOtpy({ status: 402, body: { error: 'insufficient_balance' } });
    await expect(startPhoneOtp('09120000001', 0)).rejects.toMatchObject({ code: 'DAILY_LIMIT' });
    await expect(startPhoneOtp('09120000002', 0)).rejects.toMatchObject({ code: 'DAILY_LIMIT' });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('blocks further sends today when a send was billed (free: false)', async () => {
    const { fn } = useOtpy({ status: 200, body: { free: false } });
    await startPhoneOtp('09120000001', 0);
    await expect(startPhoneOtp('09120000002', 0)).rejects.toMatchObject({ code: 'DAILY_LIMIT' });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('rate limits and daily cap', () => {
  const ok = () => setSmsGateway(new OtpyProvider({ apiKey: 'k', fetchImpl: mockFetch({ status: 200, body: { free: true } }).fn }));

  it('caps real SMS per day at PHONE_OTP_DAILY_CAP (default 10 = OTPy free quota)', async () => {
    ok();
    process.env.PHONE_OTP_PER_IP_DAILY = '0';
    process.env.PHONE_OTP_PER_IP_HOURLY = '0';
    for (let i = 0; i < 10; i += 1) await startPhoneOtp(`0912000${String(i).padStart(4, '0')}`, 0, { ip: '9.9.9.9' });
    await expect(startPhoneOtp('09129999999', 0)).rejects.toMatchObject({ code: 'DAILY_LIMIT' });
  });

  it('the cap does not apply to the console/test gateway', async () => {
    process.env.PHONE_OTP_DAILY_CAP = '1';
    await startPhoneOtp('09120000001', 0);
    await expect(startPhoneOtp('09120000002', 0)).resolves.toHaveProperty('devCode');
  });

  it('limits codes per number per hour', async () => {
    process.env.PHONE_OTP_PER_PHONE_HOURLY = '2';
    await startPhoneOtp('09123456789', 0);
    await startPhoneOtp('09123456789', 31_000);
    await expect(startPhoneOtp('09123456789', 62_000)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('limits codes per IP', async () => {
    process.env.PHONE_OTP_PER_IP_HOURLY = '2';
    await startPhoneOtp('09120000001', 0, { ip: '5.6.7.8' });
    await startPhoneOtp('09120000002', 0, { ip: '5.6.7.8' });
    await expect(startPhoneOtp('09120000003', 0, { ip: '5.6.7.8' })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(startPhoneOtp('09120000003', 0, { ip: '5.6.7.9' })).resolves.toHaveProperty('phone');
  });

  it('counts days in Tehran time (OTPy resets at Tehran midnight)', () => {
    // 2026-12-25 20:29 UTC = 2026-12-25 23:59 Tehran; 20:31 UTC = next day there.
    expect(tehranDay(Date.UTC(2026, 11, 25, 20, 29))).toBe('2026-12-25');
    expect(tehranDay(Date.UTC(2026, 11, 25, 20, 31))).toBe('2026-12-26');
  });
});

describe('OTP stores', () => {
  it('memory store expires keys and counts with a TTL', async () => {
    let now = 0;
    const store = new MemoryOtpStore(() => now);
    await store.set('a', 'x', 100);
    expect(await store.incr('c', 100)).toBe(1);
    expect(await store.incr('c', 100)).toBe(2);
    now = 150;
    expect(await store.get('a')).toBeNull();
    expect(await store.incr('c', 100)).toBe(1);
  });

  it('redis store prefixes keys and sets the TTL on the first increment only', async () => {
    const data = new Map<string, string>();
    const client = {
      get: jest.fn(async (k: string) => data.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => { data.set(k, v); }),
      del: jest.fn(async (k: string) => { data.delete(k); }),
      incr: jest.fn(async (k: string) => { const n = Number(data.get(k) || 0) + 1; data.set(k, String(n)); return n; }),
      pExpire: jest.fn(async (_k: string, _ms: number) => true),
    };
    const store = new RedisOtpStore(client);
    setOtpStore(store);
    await startPhoneOtp('09123456789', 0, { ip: '1.1.1.1' });
    expect([...data.keys()].every((k) => k.startsWith('sina:phone-otp:'))).toBe(true);
    expect(client.set).toHaveBeenCalledWith('sina:phone-otp:pending:+989123456789', expect.any(String), { PX: expect.any(Number) });
    await store.incr('x', 1000);
    await store.incr('x', 1000);
    expect(client.pExpire.mock.calls.filter(([k]) => k === 'sina:phone-otp:x')).toHaveLength(1);
  });
});

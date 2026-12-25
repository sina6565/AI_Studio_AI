/**
 * Phone-number sign-up / sign-in with a one-time code (OTP).
 *
 * Off unless the owner sets PHONE_AUTH_ENABLED=true. Then:
 * - with OTPY_API_KEY set, codes go out as real SMS through OTPy (free tier:
 *   10 SMS/day, Iranian +98 mobiles only) — "live" mode;
 * - without it (or with PHONE_AUTH_MODE=test) the console/test gateway is used:
 *   no SMS is sent, the code is logged and returned to the client as `devCode`.
 * PHONE_AUTH_MODE=live with no gateway answers 503. See docs/AUTH_PHONE_OTP.md.
 *
 * Codes: 6 digits, stored only as a salted SHA-256 hash (OTPy keeps its own
 * codes; SINA stores none), valid 5 minutes, at most 5 wrong tries, one new
 * code per number every 30 seconds, plus per-number and per-IP hourly/daily
 * limits and a daily cap on real SMS sends (default 10 = OTPy's free quota).
 * Storage: in-memory, or Redis with PHONE_OTP_REDIS=true (src/auth/otpStore.ts).
 */
import crypto from 'crypto';
import { otpStore, MemoryOtpStore, setOtpStore } from './otpStore';
import { SmsGateway, SmsGatewayError } from './sms/SmsGateway';
import { ConsoleSmsGateway } from './sms/ConsoleSmsGateway';
import { otpyFromEnv, OTPY_FREE_DAILY_OTP } from './sms/OtpyProvider';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_MS = 30 * 1000;
export const OTP_LENGTH = 6;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export type PhoneAuthMode = 'test' | 'live';

export type PhoneAuthErrorCode =
  | 'INVALID_PHONE' | 'UNSUPPORTED_PHONE' | 'TOO_SOON' | 'RATE_LIMITED' | 'DAILY_LIMIT'
  | 'NO_CODE' | 'EXPIRED' | 'WRONG_CODE' | 'LOCKED' | 'NOT_CONFIGURED' | 'SMS_UNAVAILABLE';

export class PhoneAuthError extends Error {
  constructor(public code: PhoneAuthErrorCode, message: string, public retryAfterMs?: number) {
    super(message);
    this.name = 'PhoneAuthError';
  }
}

/**
 * Production lockdown (2026-12-25): test mode returns the code to the caller
 * (`devCode`), which would let anyone sign in as any phone number. In
 * production phone sign-in is therefore OFF unless a real SMS gateway (live
 * mode) is configured, whatever PHONE_AUTH_ENABLED / PHONE_AUTH_MODE say.
 */
export function isPhoneAuthEnabled(): boolean {
  if (String(process.env.PHONE_AUTH_ENABLED || '').trim().toLowerCase() !== 'true') return false;
  if ((process.env.NODE_ENV || 'development') === 'production' && phoneAuthMode() !== 'live') return false;
  return true;
}

/**
 * Explicit PHONE_AUTH_MODE wins; otherwise "live" when a real gateway is
 * configured (OTPY_API_KEY or a registered sender) and "test" when not.
 */
export function phoneAuthMode(): PhoneAuthMode {
  const explicit = String(process.env.PHONE_AUTH_MODE || '').trim().toLowerCase();
  if (explicit === 'live') return 'live';
  if (explicit === 'test') return 'test';
  return liveGateway() ? 'live' : 'test';
}

/** Legacy plain sender (kept for compatibility): SINA makes the code, the sender delivers the text. */
export interface SmsSender {
  send(phone: string, text: string): Promise<void>;
}
let registered: SmsGateway | null = null;
export function setSmsSender(next: SmsSender | null): void {
  registered = next ? {
    name: 'custom', kind: 'local', live: true, supportedPrefixes: [],
    send: async (phone, _code, text) => { await next.send(phone, text); return {}; },
  } : null;
}
/** Register any SmsGateway (tests, or a future provider); null clears it. */
export function setSmsGateway(next: SmsGateway | null): void { registered = next; }

const consoleGateway = new ConsoleSmsGateway();
function liveGateway(): SmsGateway | null {
  return registered || otpyFromEnv();
}
/** The gateway used for the current mode, or null (live mode, nothing configured). */
export function activeSmsGateway(): SmsGateway | null {
  return phoneAuthMode() === 'live' ? liveGateway() : consoleGateway;
}

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}
/** Limits (env-tunable). 0 turns a limit off, except the daily SMS cap where 0 blocks real sends. */
export function phoneOtpLimits() {
  return {
    perPhoneHourly: intEnv('PHONE_OTP_PER_PHONE_HOURLY', 3),
    perPhoneDaily: intEnv('PHONE_OTP_PER_PHONE_DAILY', 5),
    perIpHourly: intEnv('PHONE_OTP_PER_IP_HOURLY', 5),
    perIpDaily: intEnv('PHONE_OTP_PER_IP_DAILY', 10),
    perDeviceDaily: intEnv('PHONE_OTP_PER_DEVICE_DAILY', 5),
    dailyCap: intEnv('PHONE_OTP_DAILY_CAP', OTPY_FREE_DAILY_OTP),
  };
}

/** Calendar day in Asia/Tehran (OTPy resets its free quota at Tehran midnight). */
export function tehranDay(now: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Latin digits for Persian / Arabic-Indic ones. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (d) => {
    const p = PERSIAN_DIGITS.indexOf(d);
    return String(p >= 0 ? p : ARABIC_DIGITS.indexOf(d));
  });
}

/**
 * Normalise to E.164 (+<country><number>). Accepts "+98 912 345 6789",
 * "00989123456789", Iranian local "09123456789", and Persian digits.
 * Returns null for anything that is not a plausible mobile number.
 */
export function normalizePhone(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let v = toLatinDigits(raw).trim().replace(/[\s().-]/g, '');
  if (v.startsWith('00')) v = `+${v.slice(2)}`;
  if (/^09\d{9}$/.test(v)) v = `+98${v.slice(1)}`;
  if (/^9\d{9}$/.test(v)) v = `+98${v}`;
  if (!/^\+[1-9]\d{7,14}$/.test(v)) return null;
  if (v.startsWith('+98') && !/^\+989\d{9}$/.test(v)) return null;
  return v;
}

interface Pending { gateway: string; hash?: string; salt?: string; expiresAt: number; attempts: number; sentAt: number }
const pendingKey = (phone: string) => `pending:${phone}`;
const hashCode = (code: string, salt: string) => crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
const maskPhone = (phone: string) => `${phone.slice(0, 4)}…${phone.slice(-2)}`;

async function readPending(phone: string): Promise<Pending | null> {
  const raw = await otpStore().get(pendingKey(phone));
  if (!raw) return null;
  try { return JSON.parse(raw) as Pending; } catch { return null; }
}
async function writePending(phone: string, entry: Pending, now: number): Promise<void> {
  // Store TTL is only for clean-up; expiry is enforced with entry.expiresAt.
  await otpStore().set(pendingKey(phone), JSON.stringify(entry), Math.max(entry.expiresAt - now, 0) + 60_000);
}

export function generateCode(): string {
  return String(crypto.randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
}

async function hit(key: string, ttlMs: number, limit: number, message: string): Promise<void> {
  if (limit <= 0) return;
  const count = await otpStore().incr(key, ttlMs);
  if (count > limit) throw new PhoneAuthError('RATE_LIMITED', message);
}

function gatewayError(error: unknown): PhoneAuthError {
  if (error instanceof PhoneAuthError) return error;
  if (error instanceof SmsGatewayError) {
    if (error.code === 'GATEWAY_QUOTA') return new PhoneAuthError('DAILY_LIMIT', 'Today\'s SMS limit is reached. Please try again tomorrow or sign in with email', error.retryAfterMs);
    if (error.code === 'GATEWAY_RATE_LIMITED') return new PhoneAuthError('RATE_LIMITED', 'Too many code requests. Please wait a little', error.retryAfterMs);
    if (error.code === 'GATEWAY_BAD_PHONE') return new PhoneAuthError('UNSUPPORTED_PHONE', 'SMS codes can only be sent to Iranian mobile numbers for now');
  }
  return new PhoneAuthError('SMS_UNAVAILABLE', 'The SMS service is not available right now. Please try again later');
}

export interface StartOptions { ip?: string; /** Hashed install id (see antiAbuse/device.ts). */ deviceHash?: string }

/** Start a sign-in: make and send a code. Returns the code only in test mode. */
export async function startPhoneOtp(rawPhone: string, now = Date.now(), options: StartOptions = {}): Promise<{ phone: string; expiresInMs: number; devCode?: string }> {
  if (!isPhoneAuthEnabled()) throw new PhoneAuthError('NOT_CONFIGURED', 'Phone sign-in is not enabled on this server');
  const gateway = activeSmsGateway();
  if (!gateway) throw new PhoneAuthError('NOT_CONFIGURED', 'No SMS gateway is configured');
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new PhoneAuthError('INVALID_PHONE', 'Enter a valid mobile number');
  if (gateway.supportedPrefixes.length && !gateway.supportedPrefixes.some((p) => phone.startsWith(p))) {
    throw new PhoneAuthError('UNSUPPORTED_PHONE', 'SMS codes can only be sent to Iranian mobile numbers for now');
  }
  const prev = await readPending(phone);
  if (prev && now - prev.sentAt < OTP_RESEND_MS) {
    throw new PhoneAuthError('TOO_SOON', 'Please wait before asking for a new code', OTP_RESEND_MS - (now - prev.sentAt));
  }

  const limits = phoneOtpLimits();
  const day = tehranDay(now);
  if (options.ip) {
    await hit(`ip:h:${options.ip}`, HOUR_MS, limits.perIpHourly, 'Too many code requests from this network. Please try again later');
    await hit(`ip:d:${day}:${options.ip}`, DAY_MS, limits.perIpDaily, 'Too many code requests from this network today');
  }
  if (options.deviceHash) {
    await hit(`dev:d:${day}:${options.deviceHash}`, DAY_MS, limits.perDeviceDaily, 'Too many code requests from this device today');
  }
  await hit(`phone:h:${phone}`, HOUR_MS, limits.perPhoneHourly, 'Too many codes for this number. Please try again later');
  await hit(`phone:d:${day}:${phone}`, DAY_MS, limits.perPhoneDaily, 'Too many codes for this number today');
  // Daily cap on real SMS (keeps the project inside the gateway's free quota).
  const capKey = `cap:${gateway.name}:${day}`;
  if (gateway.live) {
    const sent = await otpStore().incr(capKey, DAY_MS + HOUR_MS);
    if (sent > limits.dailyCap) {
      throw new PhoneAuthError('DAILY_LIMIT', 'Today\'s SMS limit is reached. Please try again tomorrow or sign in with email');
    }
  }

  const code = gateway.kind === 'local' ? generateCode() : '';
  const salt = gateway.kind === 'local' ? crypto.randomBytes(8).toString('hex') : undefined;
  let result;
  try {
    result = await gateway.send(phone, code, `SINA AI STUDIO code: ${code}`);
  } catch (error) {
    if (gateway.live && error instanceof SmsGatewayError && error.code === 'GATEWAY_QUOTA') {
      // The gateway says today's quota is gone: stop trying until tomorrow (Tehran time).
      await otpStore().set(capKey, String(Number.MAX_SAFE_INTEGER), DAY_MS + HOUR_MS);
    }
    throw gatewayError(error);
  }
  if (gateway.live && result.free === false) {
    // A send outside the free quota was billed: block further sends today.
    console.warn(`[phone-auth] ${gateway.name} billed a send outside its free quota; blocking SMS until tomorrow`);
    await otpStore().set(capKey, String(Number.MAX_SAFE_INTEGER), DAY_MS + HOUR_MS);
  }
  const ttlMs = result.ttlSeconds ? Math.min(result.ttlSeconds * 1000, OTP_TTL_MS * 2) : OTP_TTL_MS;
  await writePending(phone, {
    gateway: gateway.name,
    ...(salt ? { hash: hashCode(code, salt), salt } : {}),
    expiresAt: now + ttlMs, attempts: 0, sentAt: now,
  }, now);
  if (gateway.live) {
    console.info(`[phone-auth] code sent to ${maskPhone(phone)} via ${gateway.name}${result.requestId ? ` (${result.requestId})` : ''}`);
    return { phone, expiresInMs: ttlMs };
  }
  // TEST mode: nothing is sent anywhere.
  return { phone, expiresInMs: ttlMs, devCode: code };
}

/** Check a code. Succeeds once; the code is consumed. */
export async function verifyPhoneOtp(rawPhone: string, rawCode: string, now = Date.now()): Promise<string> {
  if (!isPhoneAuthEnabled()) throw new PhoneAuthError('NOT_CONFIGURED', 'Phone sign-in is not enabled on this server');
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new PhoneAuthError('INVALID_PHONE', 'Enter a valid mobile number');
  const code = toLatinDigits(String(rawCode || '')).trim();
  const entry = await readPending(phone);
  if (!entry) throw new PhoneAuthError('NO_CODE', 'Ask for a code first');
  if (now > entry.expiresAt) {
    await otpStore().del(pendingKey(phone));
    throw new PhoneAuthError('EXPIRED', 'The code has expired');
  }
  if (entry.attempts >= OTP_MAX_ATTEMPTS) {
    await otpStore().del(pendingKey(phone));
    throw new PhoneAuthError('LOCKED', 'Too many wrong codes. Ask for a new one');
  }

  let ok = false;
  if (entry.hash && entry.salt) {
    ok = /^\d{6}$/.test(code)
      && crypto.timingSafeEqual(Buffer.from(hashCode(code, entry.salt), 'hex'), Buffer.from(entry.hash, 'hex'));
  } else {
    const gateway = activeSmsGateway();
    if (!gateway || gateway.name !== entry.gateway || typeof gateway.verify !== 'function') {
      await otpStore().del(pendingKey(phone));
      throw new PhoneAuthError('NO_CODE', 'Ask for a code first');
    }
    if (/^\d{4,8}$/.test(code)) {
      try {
        ok = await gateway.verify(phone, code);
      } catch (error) {
        // A gateway outage is not the user's wrong try.
        throw gatewayError(error);
      }
    }
  }

  if (!ok) {
    entry.attempts += 1;
    if (entry.attempts >= OTP_MAX_ATTEMPTS) await otpStore().del(pendingKey(phone));
    else await writePending(phone, entry, now);
    throw new PhoneAuthError(entry.attempts >= OTP_MAX_ATTEMPTS ? 'LOCKED' : 'WRONG_CODE', 'That code is not right');
  }
  await otpStore().del(pendingKey(phone));
  return phone;
}

/** Phone accounts get a placeholder address (the schema needs one); never mailed. */
export function phonePlaceholderEmail(phone: string): string {
  return `phone-${phone.replace(/\D/g, '')}@phone.sina-ai.invalid`;
}

/** Test helper: fresh in-memory store, no registered gateway. */
export function resetPhoneOtpStore(): void {
  registered = null;
  setOtpStore(new MemoryOtpStore());
}

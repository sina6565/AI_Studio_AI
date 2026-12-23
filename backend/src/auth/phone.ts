/**
 * Phone-number sign-up / sign-in with a one-time code (OTP).
 *
 * Free only: no SMS gateway has been chosen yet, so the feature is OFF unless
 * the owner sets PHONE_AUTH_ENABLED=true, and then it runs in TEST mode
 * (PHONE_AUTH_MODE=test, the default): no SMS is sent, the code is written to
 * the server log and returned to the client as `devCode` so the flow can be
 * tried end to end. A real gateway plugs in through `setSmsSender()`; until
 * one is registered, PHONE_AUTH_MODE=live answers 503.
 *
 * Codes: 6 digits, stored only as a salted SHA-256 hash, valid 5 minutes,
 * at most 5 wrong tries, one new code per number every 30 seconds. Storage is
 * in-memory (single instance); move it to Redis/Mongo before scaling out.
 */
import crypto from 'crypto';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_MS = 30 * 1000;
export const OTP_LENGTH = 6;

export type PhoneAuthMode = 'test' | 'live';

export class PhoneAuthError extends Error {
  constructor(public code: 'INVALID_PHONE' | 'TOO_SOON' | 'NO_CODE' | 'EXPIRED' | 'WRONG_CODE' | 'LOCKED' | 'NOT_CONFIGURED', message: string, public retryAfterMs?: number) {
    super(message);
    this.name = 'PhoneAuthError';
  }
}

export function isPhoneAuthEnabled(): boolean {
  return String(process.env.PHONE_AUTH_ENABLED || '').trim().toLowerCase() === 'true';
}

export function phoneAuthMode(): PhoneAuthMode {
  return String(process.env.PHONE_AUTH_MODE || 'test').trim().toLowerCase() === 'live' ? 'live' : 'test';
}

/** Interface for a future SMS gateway (none is wired in: free only). */
export interface SmsSender {
  send(phone: string, text: string): Promise<void>;
}
let sender: SmsSender | null = null;
export function setSmsSender(next: SmsSender | null): void {
  sender = next;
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

interface Pending { hash: string; salt: string; expiresAt: number; attempts: number; sentAt: number }
const pending = new Map<string, Pending>();

const hashCode = (code: string, salt: string) => crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');

export function generateCode(): string {
  return String(crypto.randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
}

/** Start a sign-in: make and "send" a code. Returns the code only in test mode. */
export async function startPhoneOtp(rawPhone: string, now = Date.now()): Promise<{ phone: string; expiresInMs: number; devCode?: string }> {
  if (!isPhoneAuthEnabled()) throw new PhoneAuthError('NOT_CONFIGURED', 'Phone sign-in is not enabled on this server');
  const mode = phoneAuthMode();
  if (mode === 'live' && !sender) throw new PhoneAuthError('NOT_CONFIGURED', 'No SMS gateway is configured');
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new PhoneAuthError('INVALID_PHONE', 'Enter a valid mobile number');
  const prev = pending.get(phone);
  if (prev && now - prev.sentAt < OTP_RESEND_MS) {
    throw new PhoneAuthError('TOO_SOON', 'Please wait before asking for a new code', OTP_RESEND_MS - (now - prev.sentAt));
  }
  const code = generateCode();
  const salt = crypto.randomBytes(8).toString('hex');
  pending.set(phone, { hash: hashCode(code, salt), salt, expiresAt: now + OTP_TTL_MS, attempts: 0, sentAt: now });
  if (mode === 'live' && sender) {
    await sender.send(phone, `SINA AI STUDIO code: ${code}`);
    return { phone, expiresInMs: OTP_TTL_MS };
  }
  // TEST mode: nothing is sent anywhere.
  console.info(`[phone-auth:test] OTP for ${phone.slice(0, 4)}…${phone.slice(-2)} is ${code}`);
  return { phone, expiresInMs: OTP_TTL_MS, devCode: code };
}

/** Check a code. Succeeds once; the code is consumed. */
export function verifyPhoneOtp(rawPhone: string, rawCode: string, now = Date.now()): string {
  if (!isPhoneAuthEnabled()) throw new PhoneAuthError('NOT_CONFIGURED', 'Phone sign-in is not enabled on this server');
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new PhoneAuthError('INVALID_PHONE', 'Enter a valid mobile number');
  const code = toLatinDigits(String(rawCode || '')).trim();
  const entry = pending.get(phone);
  if (!entry) throw new PhoneAuthError('NO_CODE', 'Ask for a code first');
  if (now > entry.expiresAt) {
    pending.delete(phone);
    throw new PhoneAuthError('EXPIRED', 'The code has expired');
  }
  if (entry.attempts >= OTP_MAX_ATTEMPTS) {
    pending.delete(phone);
    throw new PhoneAuthError('LOCKED', 'Too many wrong codes. Ask for a new one');
  }
  const ok = /^\d{6}$/.test(code)
    && crypto.timingSafeEqual(Buffer.from(hashCode(code, entry.salt), 'hex'), Buffer.from(entry.hash, 'hex'));
  if (!ok) {
    entry.attempts += 1;
    if (entry.attempts >= OTP_MAX_ATTEMPTS) pending.delete(phone);
    throw new PhoneAuthError(entry.attempts >= OTP_MAX_ATTEMPTS ? 'LOCKED' : 'WRONG_CODE', 'That code is not right');
  }
  pending.delete(phone);
  return phone;
}

/** Phone accounts get a placeholder address (the schema needs one); never mailed. */
export function phonePlaceholderEmail(phone: string): string {
  return `phone-${phone.replace(/\D/g, '')}@phone.sina-ai.invalid`;
}

/** Test helper. */
export function resetPhoneOtpStore(): void {
  pending.clear();
}

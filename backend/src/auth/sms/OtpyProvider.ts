/**
 * OTPy (https://otpy.ir) managed OTP gateway for Iranian mobile numbers.
 *
 * Written from OTPy's public REST docs (https://otpy.ir/docs, checked 2026-12-25);
 * no OTPy SDK code is used. API:
 *   POST {base}/v1/otp/send    { phone }        -> { request_id, ttl_seconds, free }
 *   POST {base}/v1/otp/verify  { phone, code }  -> { verified: boolean }
 * Auth: `Authorization: Bearer <OTPY_API_KEY>` (server side only).
 * Errors come back as `{ error: "<code>" }`; 429 codes include daily_limit,
 * hourly_limit, key_limit, rate_limited (optionally with retry_in seconds) and
 * 402 insufficient_balance when the free daily quota is used up and the wallet
 * is empty. OTPy accepts Iranian mobiles only (09xxxxxxxxx / +989xxxxxxxxx).
 *
 * Free tier (PAYG plan, GET /v1/plans on 2026-12-25): 10 free OTP SMS per day
 * (day boundary: midnight Asia/Tehran), no card. Anything above that is billed
 * from the OTPy wallet, so SINA caps its own daily sends (PHONE_OTP_DAILY_CAP,
 * default 10) and treats 402 as "quota used up", never as a reason to retry.
 */
import { SmsGateway, SmsGatewayError, SmsSendResult } from './SmsGateway';

export const OTPY_DEFAULT_BASE_URL = 'https://api.otpy.ir';
export const OTPY_FREE_DAILY_OTP = 10;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface OtpyOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

/** +989123456789 -> 09123456789 (the format OTPy documents). */
export function toOtpyPhone(e164: string): string | null {
  const m = /^\+98(9\d{9})$/.exec(e164);
  return m ? `0${m[1]}` : null;
}

export class OtpyProvider implements SmsGateway {
  readonly name = 'otpy';
  readonly kind = 'managed' as const;
  readonly live = true;
  readonly supportedPrefixes = ['+98'] as const;

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(options: OtpyOptions) {
    if (!options.apiKey?.trim()) throw new Error('OTPY_API_KEY is required for the OTPy gateway');
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl || OTPY_DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs && options.timeoutMs > 0 ? options.timeoutMs : 10000;
    this.fetchImpl = options.fetchImpl || ((input, init) => fetch(input, init));
  }

  async send(phone: string): Promise<SmsSendResult> {
    const body = await this.post('/v1/otp/send', { phone: this.otpyPhone(phone) });
    const ttl = Number(body?.ttl_seconds);
    return {
      ...(Number.isFinite(ttl) && ttl > 0 ? { ttlSeconds: ttl } : {}),
      ...(typeof body?.request_id === 'string' ? { requestId: body.request_id } : {}),
      ...(typeof body?.free === 'boolean' ? { free: body.free } : {}),
    };
  }

  async verify(phone: string, code: string): Promise<boolean> {
    const body = await this.post('/v1/otp/verify', { phone: this.otpyPhone(phone), code: String(code) });
    if (typeof body?.verified !== 'boolean') {
      throw new SmsGatewayError('GATEWAY_UNAVAILABLE', 'OTPy gave an unexpected verify reply');
    }
    return body.verified;
  }

  private otpyPhone(phone: string): string {
    const local = toOtpyPhone(phone);
    if (!local) throw new SmsGatewayError('GATEWAY_BAD_PHONE', 'OTPy only delivers to Iranian mobile numbers (+98 9…)');
    return local;
  }

  private async post(path: string, payload: Record<string, string>): Promise<any> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = (error as any)?.name === 'TimeoutError' || (error as any)?.name === 'AbortError';
      throw new SmsGatewayError('GATEWAY_UNAVAILABLE', timedOut ? 'OTPy did not answer in time' : 'Could not reach OTPy');
    }
    let body: any = null;
    try { body = await response.json(); } catch { body = null; }
    if (response.ok) return body;

    const code = typeof body?.error === 'string' ? body.error : typeof body?.error?.code === 'string' ? body.error.code : '';
    const retryIn = Number(body?.retry_in ?? response.headers?.get?.('retry-after'));
    const retryAfterMs = Number.isFinite(retryIn) && retryIn > 0 ? Math.round(retryIn * 1000) : undefined;
    if (response.status === 402 || code === 'insufficient_balance') {
      throw new SmsGatewayError('GATEWAY_QUOTA', 'The free daily SMS quota is used up', undefined, code || 'insufficient_balance');
    }
    if (response.status === 429) {
      if (['daily_limit', 'hourly_limit', 'key_limit'].includes(code)) {
        throw new SmsGatewayError('GATEWAY_QUOTA', 'The SMS gateway limit is reached', retryAfterMs, code);
      }
      throw new SmsGatewayError('GATEWAY_RATE_LIMITED', 'Too many SMS requests', retryAfterMs, code || 'rate_limited');
    }
    if (response.status === 401 || response.status === 403 || code === 'unauthorized') {
      throw new SmsGatewayError('GATEWAY_AUTH', 'OTPy rejected the API key', undefined, code || 'unauthorized');
    }
    if (code === 'bad_phone') throw new SmsGatewayError('GATEWAY_BAD_PHONE', 'OTPy rejected the phone number', undefined, code);
    throw new SmsGatewayError('GATEWAY_UNAVAILABLE', `OTPy answered HTTP ${response.status}`, retryAfterMs, code || undefined);
  }
}

/** OTPy gateway from env, or null when OTPY_API_KEY is not set. */
export function otpyFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl?: FetchLike): OtpyProvider | null {
  const apiKey = String(env.OTPY_API_KEY || '').trim();
  if (!apiKey) return null;
  return new OtpyProvider({
    apiKey,
    baseUrl: env.OTPY_BASE_URL || undefined,
    timeoutMs: Number(env.OTPY_TIMEOUT_MS || 10000),
    fetchImpl,
  });
}

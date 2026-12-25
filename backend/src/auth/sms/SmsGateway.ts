/**
 * SMS gateways for phone sign-in (one-time codes).
 *
 * Two shapes exist:
 * - `local`: SINA makes the 6-digit code, keeps its salted hash and checks it;
 *   the gateway only delivers the text (console/test gateway, or a plain
 *   SmsSender registered with setSmsSender()).
 * - `managed`: the gateway makes, sends and checks the code itself and only
 *   answers verified true/false (OTPy). SINA still keeps expiry, attempt and
 *   rate-limit bookkeeping so behaviour stays the same for every gateway.
 */

export type SmsGatewayKind = 'local' | 'managed';

export interface SmsSendResult {
  /** Seconds the code stays valid, when the gateway says so. */
  ttlSeconds?: number;
  /** Gateway request id (safe to log; never the code). */
  requestId?: string;
  /** False when the gateway billed this send (outside its free quota). */
  free?: boolean;
}

export interface SmsGateway {
  readonly name: string;
  readonly kind: SmsGatewayKind;
  /** True when sends really leave the server (live); false for the console/test gateway. */
  readonly live: boolean;
  /** E.164 prefixes this gateway can deliver to; empty = any. */
  readonly supportedPrefixes: readonly string[];
  /**
   * local: deliver `text` (which contains `code`) to `phone`.
   * managed: ask the gateway to make and send a code to `phone` (code/text unused).
   */
  send(phone: string, code: string, text: string): Promise<SmsSendResult>;
  /** managed gateways only: check a code with the gateway. */
  verify?(phone: string, code: string): Promise<boolean>;
}

export type SmsGatewayErrorCode =
  | 'GATEWAY_QUOTA' // daily/hourly/key cap at the gateway, or free quota used up
  | 'GATEWAY_RATE_LIMITED'
  | 'GATEWAY_BAD_PHONE'
  | 'GATEWAY_AUTH' // bad / missing key
  | 'GATEWAY_UNAVAILABLE'; // network, timeout, 5xx, unexpected reply

export class SmsGatewayError extends Error {
  constructor(public code: SmsGatewayErrorCode, message: string, public retryAfterMs?: number, public gatewayCode?: string) {
    super(message);
    this.name = 'SmsGatewayError';
  }
}

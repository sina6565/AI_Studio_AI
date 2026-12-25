import { SmsGateway, SmsSendResult } from './SmsGateway';

/**
 * Test gateway (no SMS leaves the server). The code is written to the server
 * log, masked number only, and phone.ts returns it to the client as devCode.
 * Used whenever no real gateway is configured (OTPY_API_KEY missing) or
 * PHONE_AUTH_MODE=test is set explicitly.
 */
export class ConsoleSmsGateway implements SmsGateway {
  readonly name = 'console';
  readonly kind = 'local' as const;
  readonly live = false;
  readonly supportedPrefixes: readonly string[] = [];

  async send(phone: string, code: string): Promise<SmsSendResult> {
    console.info(`[phone-auth:test] OTP for ${phone.slice(0, 4)}…${phone.slice(-2)} is ${code}`);
    return {};
  }
}

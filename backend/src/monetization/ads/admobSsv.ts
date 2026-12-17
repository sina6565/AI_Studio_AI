/**
 * Google AdMob rewarded ads: server-side verification (SSV).
 *
 * When a user finishes a rewarded ad, Google calls our callback URL:
 *   GET /api/v1/credits/ads/callback/admob?ad_network=…&ad_unit=…
 *       &custom_data=<sessionId>.<nonce>&reward_amount=…&reward_item=…
 *       &timestamp=…&transaction_id=…&user_id=<our userId>
 *       &signature=…&key_id=…
 * `signature` and `key_id` are always the last two parameters. The signed
 * message is the raw query string before "&signature=", signed with ECDSA
 * P-256/SHA-256; the public keys are published at
 * https://www.gstatic.com/admob/reward/verifier-keys.json
 * (https://developers.google.com/admob/android/ssv).
 *
 * The app (when SINA's mobile app integrates AdMob) must set
 * ServerSideVerificationOptions { userId, customData: "<sessionId>.<nonce>" }
 * from POST /credits/ads/start before showing the ad.
 */

import { createPublicKey, verify as cryptoVerify, KeyObject } from 'crypto';
import axios from 'axios';
import { getMonetizationConfig } from '../config';
import type { AdSession } from '../store/types';
import type { AdProviderPublicInfo, AdVerifyResult, RewardedAdProvider } from './types';

export const ADMOB_KEYS_URL_PROD = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
export const ADMOB_KEYS_URL_TEST = 'https://www.gstatic.com/admob/reward/verifier-keys-test.json';

export type AdmobKeyFetcher = (url: string) => Promise<Array<{ keyId: number | string; pem: string }>>;

const defaultFetcher: AdmobKeyFetcher = async (url) => {
  const res = await axios.get(url, { timeout: 8000 });
  const keys = Array.isArray(res.data?.keys) ? res.data.keys : [];
  return keys.map((k: { keyId: number | string; pem: string }) => ({ keyId: k.keyId, pem: k.pem }));
};

export interface ParsedSsv {
  message: string;
  signature: Buffer;
  keyId: string;
  params: URLSearchParams;
}

/** Split a raw query string into the signed message and its signature. */
export function parseSsvQuery(rawQuery: string): ParsedSsv | null {
  const query = rawQuery.startsWith('?') ? rawQuery.slice(1) : rawQuery;
  const idx = query.indexOf('&signature=');
  if (idx <= 0) return null;
  const message = query.slice(0, idx);
  const tail = new URLSearchParams(query.slice(idx + 1));
  const signature = tail.get('signature');
  const keyId = tail.get('key_id');
  // signature and key_id must be the last two parameters, in that order.
  if (!signature || !keyId || [...tail.keys()].join(',') !== 'signature,key_id') return null;
  let sig: Buffer;
  try {
    sig = Buffer.from(signature.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  } catch {
    return null;
  }
  if (!sig.length) return null;
  return { message, signature: sig, keyId, params: new URLSearchParams(message) };
}

export class AdMobSsvProvider implements RewardedAdProvider {
  readonly id = 'admob';
  /** Only Google's signed callback completes an AdMob session. */
  readonly clientCompletes = false;
  private cache: { url: string; at: number; keys: Map<string, KeyObject> } | null = null;

  constructor(private fetcher: AdmobKeyFetcher = defaultFetcher, private cacheMs = 24 * 3600 * 1000) {}

  isEnabled(): boolean {
    return getMonetizationConfig().ads.admob.enabled;
  }

  info(): AdProviderPublicInfo {
    return {
      id: this.id,
      region: 'international',
      platforms: ['android', 'ios'],
      verification: 'server',
      enabled: this.isEnabled(),
      clientConfig: {
        adUnitIds: getMonetizationConfig().ads.admob.adUnitIds,
        // Google's public sample rewarded units: always safe in development builds.
        // https://developers.google.com/admob/android/test-ads#sample_ad_units
        testAdUnitIds: { android: 'ca-app-pub-3940256099942544/5224354917', ios: 'ca-app-pub-3940256099942544/1712485313' },
      },
      setupHint:
        'Create an AdMob rewarded ad unit, set its SSV callback URL to https://<your-api>/api/v1/credits/ads/callback/admob, ' +
        'then set ADMOB_SSV_ENABLED=true and ADMOB_AD_UNIT_IDS.',
    };
  }

  private async keys(): Promise<Map<string, KeyObject>> {
    const url = getMonetizationConfig().ads.admob.useTestKeys ? ADMOB_KEYS_URL_TEST : ADMOB_KEYS_URL_PROD;
    if (this.cache && this.cache.url === url && Date.now() - this.cache.at < this.cacheMs) return this.cache.keys;
    const list = await this.fetcher(url);
    const map = new Map<string, KeyObject>();
    for (const k of list) {
      try {
        map.set(String(k.keyId), createPublicKey(k.pem));
      } catch {
        // skip malformed keys
      }
    }
    this.cache = { url, at: Date.now(), keys: map };
    return map;
  }

  /** Verify a raw callback query string's signature. */
  async verifySignature(rawQuery: string): Promise<{ ok: boolean; reason?: string; parsed?: ParsedSsv }> {
    const parsed = parseSsvQuery(rawQuery);
    if (!parsed) return { ok: false, reason: 'malformed_callback' };
    let keys = await this.keys();
    if (!keys.has(parsed.keyId)) {
      this.cache = null; // Google rotates keys: refetch once
      keys = await this.keys();
    }
    const key = keys.get(parsed.keyId);
    if (!key) return { ok: false, reason: 'unknown_key_id' };
    const valid = cryptoVerify('sha256', Buffer.from(parsed.message, 'utf8'), { key, dsaEncoding: 'der' }, parsed.signature);
    return valid ? { ok: true, parsed } : { ok: false, reason: 'bad_signature' };
  }

  async verify(session: AdSession, payload: Record<string, unknown>): Promise<AdVerifyResult> {
    if (!this.isEnabled()) return { ok: false, reason: 'provider_disabled' };
    const rawQuery = typeof payload.rawQuery === 'string' ? payload.rawQuery : '';
    const sig = await this.verifySignature(rawQuery);
    if (!sig.ok || !sig.parsed) return { ok: false, reason: sig.reason };
    const params = sig.parsed.params;
    if (params.get('user_id') !== session.userId) return { ok: false, reason: 'user_mismatch' };
    const allowedUnits = getMonetizationConfig().ads.admob.adUnitIds;
    const unit = params.get('ad_unit') || '';
    if (allowedUnits.length && !allowedUnits.some((u) => u === unit || u.endsWith(`/${unit}`))) {
      return { ok: false, reason: 'unknown_ad_unit' };
    }
    const transactionId = params.get('transaction_id');
    if (!transactionId) return { ok: false, reason: 'missing_transaction_id' };
    return { ok: true, providerRef: transactionId };
  }
}

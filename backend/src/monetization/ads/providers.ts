/**
 * Rewarded-ad provider adapters.
 *
 *  dev-mock      local development only (NODE_ENV !== 'production').
 *  adsense-h5    Google AdSense H5 Games Ads, Ad Placement API
 *                adBreak({type:'reward'}) on the web. Client-attested.
 *                https://developers.google.com/ad-placement/apis
 *  admob         Google AdMob rewarded ads (Android/iOS) with server-side
 *                verification: Google calls our callback URL with an ECDSA
 *                signature we verify against Google's published keys.
 *                https://developers.google.com/admob/android/ssv
 *  tapsell       Tapsell (Iran) S2S verification: POST {suggestionId} to
 *                Tapsell, `{"valid": true}` means a real, unused rewarded view.
 *                Documented for the legacy Tapsell SDK; must be activated by
 *                Tapsell (publishers@tapsell.ir). Android app only.
 *                https://developer.tapsell.ir/docs/sdk-legacy/platforms/s2s
 *  adivery       Adivery (Iran, a Yektanet company) Android rewarded ads.
 *                Fallback for Tapsell. Client-attested (the SDK's reward
 *                callback), so its reward should stay small; off by default.
 *                https://docs.adivery.com/
 *  yektanet      Yektanet (Iran): stub. As of 2026-12-10 its public docs offer
 *                web display/native, VAST pre-roll and the Adivery Android SDK
 *                (interstitial/app-open) but no rewarded format with server
 *                verification. https://docs.yektanet.com/
 */

import axios from 'axios';
import { getMonetizationConfig } from '../config';
import type { AdSession } from '../store/types';
import type { AdProviderPublicInfo, AdVerifyResult, RewardedAdProvider } from './types';

export class DevMockAdProvider implements RewardedAdProvider {
  readonly id = 'dev-mock';
  readonly clientCompletes = true;
  isEnabled(): boolean {
    return getMonetizationConfig().ads.devMockEnabled;
  }
  info(): AdProviderPublicInfo {
    return {
      id: this.id,
      region: 'dev',
      platforms: ['web', 'android', 'ios'],
      verification: 'mock',
      enabled: this.isEnabled(),
      clientConfig: { simulatedSeconds: getMonetizationConfig().ads.minWatchSeconds },
      setupHint: 'Development only; always off when NODE_ENV=production.',
    };
  }
  async verify(_session: AdSession, payload: Record<string, unknown>): Promise<AdVerifyResult> {
    if (!this.isEnabled()) return { ok: false, reason: 'provider_disabled' };
    return payload.mockCompleted === true ? { ok: true } : { ok: false, reason: 'mock_not_completed' };
  }
}

export class AdSenseH5Provider implements RewardedAdProvider {
  readonly id = 'adsense-h5';
  readonly clientCompletes = true;
  isEnabled(): boolean {
    return getMonetizationConfig().ads.adsenseH5.enabled;
  }
  info(): AdProviderPublicInfo {
    const cfg = getMonetizationConfig().ads.adsenseH5;
    return {
      id: this.id,
      region: 'international',
      platforms: ['web'],
      verification: 'client',
      enabled: this.isEnabled(),
      clientConfig: cfg.enabled ? { clientId: cfg.clientId, testMode: cfg.testMode } : undefined,
      setupHint: 'Set ADSENSE_H5_ENABLED=true and ADSENSE_CLIENT_ID=ca-pub-… after AdSense approves H5 Games Ads for the site.',
    };
  }
  async verify(_session: AdSession, payload: Record<string, unknown>): Promise<AdVerifyResult> {
    if (!this.isEnabled()) return { ok: false, reason: 'provider_disabled' };
    // The Ad Placement API only tells the page; there is no server callback.
    if (payload.event !== 'adViewed') return { ok: false, reason: 'ad_not_viewed' };
    return { ok: true };
  }
}

export class TapsellProvider implements RewardedAdProvider {
  readonly id = 'tapsell';
  readonly clientCompletes = true;
  isEnabled(): boolean {
    return getMonetizationConfig().ads.tapsell.enabled;
  }
  info(): AdProviderPublicInfo {
    return {
      id: this.id,
      region: 'iran',
      platforms: ['android'],
      verification: 'server',
      enabled: this.isEnabled(),
      clientConfig: { appKey: getMonetizationConfig().ads.tapsell.appKey, zoneId: getMonetizationConfig().ads.tapsell.zoneId },
      setupHint: 'Android app only. Ask Tapsell (publishers@tapsell.ir) to activate S2S verification, then set TAPSELL_S2S_ENABLED=true.',
    };
  }
  async verify(_session: AdSession, payload: Record<string, unknown>): Promise<AdVerifyResult> {
    if (!this.isEnabled()) return { ok: false, reason: 'provider_disabled' };
    const suggestionId = typeof payload.suggestionId === 'string' ? payload.suggestionId.trim() : '';
    if (!/^[A-Za-z0-9_-]{6,128}$/.test(suggestionId)) return { ok: false, reason: 'invalid_suggestion_id' };
    const cfg = getMonetizationConfig().ads.tapsell;
    try {
      const res = await axios.post(
        cfg.verifyUrl,
        { suggestionId },
        { headers: { 'Content-Type': 'application/json' }, timeout: cfg.timeoutMs, validateStatus: () => true },
      );
      if (res.status >= 200 && res.status < 300 && res.data && res.data.valid === true) {
        return { ok: true, providerRef: suggestionId };
      }
      return { ok: false, reason: res.status >= 500 ? 'provider_unavailable' : 'not_valid' };
    } catch {
      return { ok: false, reason: 'provider_unavailable' };
    }
  }
}

export class AdiveryProvider implements RewardedAdProvider {
  readonly id = 'adivery';
  readonly clientCompletes = true;
  isEnabled(): boolean {
    return getMonetizationConfig().ads.adivery.enabled;
  }
  info(): AdProviderPublicInfo {
    const cfg = getMonetizationConfig().ads.adivery;
    return {
      id: this.id,
      region: 'iran',
      platforms: ['android'],
      verification: 'client',
      enabled: this.isEnabled(),
      clientConfig: cfg.enabled ? { appId: cfg.appId, placementId: cfg.placementId } : undefined,
      setupHint: 'Android app only. Fallback for Tapsell: set ADIVERY_ENABLED=true, ADIVERY_APP_ID and ADIVERY_REWARDED_PLACEMENT_ID from the Adivery panel.',
    };
  }
  async verify(_session: AdSession, payload: Record<string, unknown>): Promise<AdVerifyResult> {
    if (!this.isEnabled()) return { ok: false, reason: 'provider_disabled' };
    // Adivery reports the reward to the app only (onRewardedAdClosed(isRewarded)).
    if (payload.event !== 'rewarded') return { ok: false, reason: 'ad_not_rewarded' };
    return { ok: true };
  }
}

export class YektanetProvider implements RewardedAdProvider {
  readonly id = 'yektanet';
  readonly clientCompletes = false;
  isEnabled(): boolean {
    return false;
  }
  info(): AdProviderPublicInfo {
    return {
      id: this.id,
      region: 'iran',
      platforms: [],
      verification: 'none',
      enabled: false,
      setupHint:
        'Stub: Yektanet publishes no rewarded-ad format or reward verification API (checked 2026-12-10). ' +
        'Use it for regular display ads; see docs/MONETIZATION.md.',
    };
  }
  async verify(): Promise<AdVerifyResult> {
    // TODO(owner): if Yektanet/Adivery ships rewarded ads with server-side
    // verification, implement it here and flip isEnabled().
    return { ok: false, reason: 'not_supported' };
  }
}

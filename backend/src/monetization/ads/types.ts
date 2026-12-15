/**
 * Rewarded-ad provider adapter contract.
 *
 * A provider decides whether one rewarded view really happened. How strong
 * that decision is differs per network and is reported honestly:
 *  - 'server':  the network itself confirms the view to our server
 *               (AdMob SSV signed callback, Tapsell S2S validate-suggestion).
 *  - 'client':  only the browser/app says the ad was watched (AdSense H5
 *               Ad Placement API `adViewed`). Protected by nonce, minimum
 *               watch time, caps and rate limits, but spoofable by a
 *               determined user, so keep its reward small.
 *  - 'mock':    development only, never enabled in production.
 *  - 'none':    adapter stub; the network offers no rewarded flow we can use.
 */

import type { AdSession } from '../store/types';

export type VerificationStrength = 'server' | 'client' | 'mock' | 'none';

export interface AdVerifyResult {
  ok: boolean;
  reason?: string;
  /** Provider-side unique id of this view, enforced single-use across sessions. */
  providerRef?: string;
}

export interface AdProviderPublicInfo {
  id: string;
  region: 'international' | 'iran' | 'dev';
  platforms: Array<'web' | 'android' | 'ios'>;
  verification: VerificationStrength;
  enabled: boolean;
  /** Non-secret values the client needs to render the ad (publisher/client ids). */
  clientConfig?: Record<string, unknown>;
  /** Why the adapter is disabled, for the owner/operator. */
  setupHint?: string;
}

export interface RewardedAdProvider {
  readonly id: string;
  info(): AdProviderPublicInfo;
  isEnabled(): boolean;
  /**
   * Whether the browser/app may complete the session through
   * POST /credits/ads/complete. Server-callback-only providers (AdMob SSV)
   * return false: the network's callback completes the session instead.
   */
  readonly clientCompletes: boolean;
  verify(session: AdSession, payload: Record<string, unknown>): Promise<AdVerifyResult>;
}

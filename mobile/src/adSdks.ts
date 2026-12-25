/**
 * Adapters that turn a native rewarded-ad SDK into a NativeAdAdapter.
 *
 * The Expo managed build bundles no ad SDK, and no key lives here. A
 * development/store build imports the SDK it ships and hands it in:
 *
 *   import * as Ads from 'react-native-google-mobile-ads';
 *   registerAdSdks({ admob: { sdk: Ads, unitId: Config.ADMOB_REWARDED_UNIT } });
 *
 * Each adapter resolves with the network's proof (see docs/MONETIZATION.md) and
 * throws when no ad could be loaded; nativeAds.showNativeRewarded() turns both
 * outcomes into "no reward".
 */
import { registerNativeAdAdapter, type NativeAdAdapter } from './nativeAds';

/** The slice of react-native-google-mobile-ads that the adapter uses. */
export interface AdMobSdk {
  RewardedAd: {
    createForAdRequest(
      unitId: string,
      options?: { serverSideVerificationOptions?: { userId?: string; customData?: string } },
    ): AdMobRewardedAd;
  };
  RewardedAdEventType: { LOADED: string; EARNED_REWARD: string };
  AdEventType: { CLOSED: string; ERROR: string };
}

export interface AdMobRewardedAd {
  addAdEventListener(type: string, listener: (arg?: unknown) => void): () => void;
  load(): void;
  show(): Promise<void> | void;
}

/** A bridge for networks whose SDK reports the reward through a promise (Tapsell, Adivery). */
export interface RewardedBridge {
  /** Load + show one rewarded ad. `rewarded` is true only when the SDK granted the reward; `id` is the network's ad id. */
  showRewarded(): Promise<{ rewarded: boolean; id?: string }>;
}

export function createAdMobAdapter(
  sdk: AdMobSdk,
  unitId: string,
  ssv?: () => { userId?: string; customData?: string },
): NativeAdAdapter {
  return {
    showRewarded: () =>
      new Promise((resolve, reject) => {
        const ad = sdk.RewardedAd.createForAdRequest(unitId, ssv ? { serverSideVerificationOptions: ssv() } : undefined);
        const off: (() => void)[] = [];
        let earned = false;
        const done = (fn: () => void) => {
          off.forEach((f) => f());
          fn();
        };
        off.push(
          ad.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => {
            void Promise.resolve(ad.show()).catch((e) => done(() => reject(e)));
          }),
          ad.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => {
            earned = true;
          }),
          ad.addAdEventListener(sdk.AdEventType.CLOSED, () =>
            // The reward itself is confirmed by Google's signed SSV callback on the server.
            done(() => resolve({ rewarded: earned, payload: { event: 'earned', network: 'admob' } })),
          ),
          ad.addAdEventListener(sdk.AdEventType.ERROR, (e) => done(() => reject(e))),
        );
        ad.load();
      }),
  };
}

/** The slice of `@react-native-tapsell-mediation/tapsell` (1.4.0) that the bridge uses. */
export interface TapsellMediationSdk {
  requestRewardedAd(zoneId: string): Promise<string>;
  showRewardedAd(
    adId: string,
    listener: {
      onAdImpression?: () => void;
      onAdClicked?: () => void;
      onAdFailed: (error: string) => void;
      onRewarded: () => void;
      onAdClosed: (completionState: number) => void;
    },
  ): void;
}

/** Turns the Tapsell Mediation SDK (initialize() already called by the build) into a RewardedBridge. */
export function createTapsellMediationBridge(sdk: TapsellMediationSdk, zoneId: string): RewardedBridge {
  return {
    async showRewarded() {
      const id = await sdk.requestRewardedAd(zoneId);
      return new Promise((resolve, reject) => {
        let rewarded = false;
        sdk.showRewardedAd(id, {
          onRewarded: () => {
            rewarded = true;
          },
          onAdClosed: () => resolve({ rewarded, id }),
          onAdFailed: (e) => reject(new Error(e)),
        });
      });
    },
  };
}

export function createTapsellAdapter(bridge: RewardedBridge): NativeAdAdapter {
  return {
    async showRewarded() {
      const r = await bridge.showRewarded();
      if (!r.rewarded) return { rewarded: false, payload: {} };
      if (!r.id) throw new Error('tapsell: missing suggestionId');
      return { rewarded: true, payload: { suggestionId: r.id } };
    },
  };
}

export function createAdiveryAdapter(bridge: RewardedBridge): NativeAdAdapter {
  return {
    async showRewarded() {
      const r = await bridge.showRewarded();
      return { rewarded: r.rewarded, payload: r.rewarded ? { event: 'rewarded' } : {} };
    },
  };
}

export interface AdSdkConfig {
  admob?: { sdk: AdMobSdk; unitId: string; ssv?: () => { userId?: string; customData?: string } };
  tapsell?: RewardedBridge;
  adivery?: RewardedBridge;
}

/** Register every network the build ships; returns the ids registered. */
export function registerAdSdks(cfg: AdSdkConfig): string[] {
  const ids: string[] = [];
  if (cfg.tapsell) {
    registerNativeAdAdapter('tapsell', createTapsellAdapter(cfg.tapsell));
    ids.push('tapsell');
  }
  if (cfg.adivery) {
    registerNativeAdAdapter('adivery', createAdiveryAdapter(cfg.adivery));
    ids.push('adivery');
  }
  if (cfg.admob?.unitId) {
    registerNativeAdAdapter('admob', createAdMobAdapter(cfg.admob.sdk, cfg.admob.unitId, cfg.admob.ssv));
    ids.push('admob');
  }
  return ids;
}

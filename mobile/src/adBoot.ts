/**
 * Startup wiring for the native rewarded-ad SDKs.
 *
 * `adSdkModules.ts` lists the SDK modules the current build ships (empty in the
 * Expo managed build). Public ids (ad zone / unit ids, never secrets) come from
 * the Expo `extra` config. Only networks that have both a module and an id are
 * registered, so a build without SDKs behaves exactly as before.
 */
import { registerAdSdks, createTapsellMediationBridge, type AdMobSdk, type RewardedBridge, type TapsellMediationSdk } from './adSdks';

export interface InstalledAdSdks {
  tapsellMediation?: TapsellMediationSdk;
  adivery?: RewardedBridge;
  admob?: AdMobSdk;
}

export interface AdBootIds {
  tapsellZoneId?: string | null;
  admobRewardedUnit?: string | null;
}

/** Registers the networks the build ships; returns the ids registered. Never throws. */
export function bootAdSdks(sdks: InstalledAdSdks, ids: AdBootIds): string[] {
  try {
    return registerAdSdks({
      tapsell: sdks.tapsellMediation && ids.tapsellZoneId ? createTapsellMediationBridge(sdks.tapsellMediation, ids.tapsellZoneId) : undefined,
      adivery: sdks.adivery,
      admob: sdks.admob && ids.admobRewardedUnit ? { sdk: sdks.admob, unitId: ids.admobRewardedUnit } : undefined,
    });
  } catch {
    return [];
  }
}

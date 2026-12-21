import { NativeModules, Platform } from 'react-native';
import type { AdProviderInfo, PlusFeature } from './services/api';
import type { WorldId } from './worlds';
import { hasNativeAdAdapter } from './nativeAds';

/** Worlds that are part of SINA Plus (3D = 3D characters & assets). */
export const PLUS_WORLDS: Partial<Record<WorldId, PlusFeature>> = {
  game: 'game_build',
  web: 'website_build',
  threeD: 'asset_3d',
};

/** Worlds whose main builder is Plus-only (gold "Plus" badge): website builder and 3D character. */
export const PLUS_ONLY_WORLDS: WorldId[] = ['web', 'character'];

/**
 * Native rewarded-ad SDKs the app can drive. None is bundled in the Expo
 * managed build yet (they need a development/store build with the SDK's
 * native module), so each adapter checks for its module at runtime:
 *   tapsell  -> Tapsell Plus Android SDK   (Iran, primary)
 *   adivery  -> Adivery Android SDK        (Iran, fallback)
 *   admob    -> Google Mobile Ads SDK      (international, SSV)
 * Without a module, only the development test ad (dev-mock) can run.
 */
const NATIVE_MODULE: Record<string, string[]> = {
  tapsell: ['TapsellPlus', 'RNTapsellPlus'],
  adivery: ['Adivery', 'RNAdivery'],
  admob: ['RNGoogleMobileAdsModule', 'RNGoogleMobileAdsRewardedModule'],
};

export function nativeSdkAvailable(id: string, modules: Record<string, unknown> = NativeModules as Record<string, unknown>): boolean {
  if (id === 'dev-mock' || hasNativeAdAdapter(id)) return true;
  return (NATIVE_MODULE[id] ?? []).some((name) => Boolean(modules?.[name]));
}

/** Order the app tries networks in: Iranian first, then international, then the test ad. */
export const APP_AD_ORDER = ['tapsell', 'adivery', 'admob', 'dev-mock'] as const;

export function pickAppProvider(
  providers: AdProviderInfo[],
  platform: string = Platform.OS,
  modules?: Record<string, unknown>,
): AdProviderInfo | undefined {
  const os = platform === 'ios' ? 'ios' : 'android';
  for (const id of APP_AD_ORDER) {
    const p = providers.find((x) => x.id === id);
    if (p && p.enabled && p.platforms.includes(os) && nativeSdkAvailable(id, modules)) return p;
  }
  return undefined;
}

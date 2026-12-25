import { NativeModules, Platform } from 'react-native';
import type { AdProviderInfo, PlusFeature } from './services/api';
import type { WorldId } from './worlds';
import { hasNativeAdAdapter } from './nativeAds';

/**
 * Owner rule 2026-12-23 (server: backend/src/monetization/policy.ts): Plus-only =
 * website builder, game builder, 3D character. Everything else is free with credits.
 */
export const PLUS_ONLY_FEATURES = ['website_build', 'game_build', 'character_3d'] as const;

/** Worlds sealed for free users when the Plus gate is on (their whole builder is Plus). */
export const PLUS_WORLDS: Partial<Record<WorldId, PlusFeature>> = {
  game: 'game_build',
  web: 'website_build',
};

/** Worlds with a Plus-only builder (gold "Plus" badge). CHARACTER: its 3D figure is Plus; portraits and voice stay free. */
export const PLUS_ONLY_WORLDS: WorldId[] = ['web', 'game', 'character'];

/** Credits each free feature costs (server defaults, backend/src/monetization/config.ts). */
export const FREE_FEATURE_CREDITS: Record<string, number> = {
  image_generation: 2,
  audio_generation: 3,
  video_generation: 10,
  asset_3d_generation: 5,
};

/**
 * Native rewarded-ad SDKs the app can drive. None is bundled in the Expo
 * managed build yet (they need a development/store build with the SDK's
 * native module), so each adapter checks for its module at runtime:
 *   tapsell  -> Tapsell Mediation SDK (legacy Tapsell Plus also detected)   (Iran, primary)
 *   adivery  -> Adivery Android SDK        (Iran, fallback)
 *   admob    -> Google Mobile Ads SDK      (international, SSV)
 * Without a module, only the development test ad (dev-mock) can run.
 */
const NATIVE_MODULE: Record<string, string[]> = {
  tapsell: ['RNTapsellMediation', 'TapsellPlus', 'RNTapsellPlus'],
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

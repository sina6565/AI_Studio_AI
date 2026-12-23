/**
 * Native rewarded-ad bridge.
 *
 * The Expo managed build ships no ad SDK. A store/dev build registers one
 * adapter per network at start-up (Tapsell Mediation / Adivery / AdMob) with
 * registerNativeAdAdapter(); EarnScreen then calls showNativeRewarded() and
 * sends the returned payload to the server, which verifies it (server-side).
 * Nothing here holds a key: ad-unit ids come from the build's own config.
 */
export interface NativeAdResult {
  /** True only when the SDK reported the reward as earned. */
  rewarded: boolean;
  /** Network proof forwarded to /v1/credits/ads/complete (e.g. Tapsell suggestionId, Adivery reward token, AdMob SSV transaction id). */
  payload: Record<string, unknown>;
}

export interface NativeAdAdapter {
  /** Load and show one rewarded ad. Reject (throw) when no ad could be loaded. */
  showRewarded(): Promise<NativeAdResult>;
}

const adapters = new Map<string, NativeAdAdapter>();

export function registerNativeAdAdapter(id: string, adapter: NativeAdAdapter): void {
  adapters.set(id, adapter);
}

export function unregisterNativeAdAdapter(id: string): void {
  adapters.delete(id);
}

export function hasNativeAdAdapter(id: string): boolean {
  return adapters.has(id);
}

/** Resolves to the payload when the viewer earned the reward, or null when the ad was skipped, unavailable or failed. */
export async function showNativeRewarded(id: string): Promise<Record<string, unknown> | null> {
  const adapter = adapters.get(id);
  if (!adapter) return null;
  try {
    const result = await adapter.showRewarded();
    return result.rewarded ? result.payload : null;
  } catch {
    return null;
  }
}

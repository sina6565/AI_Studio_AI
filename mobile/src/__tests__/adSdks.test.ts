import { createAdMobAdapter, createAdiveryAdapter, createTapsellAdapter, registerAdSdks, type AdMobSdk } from '../adSdks';
import { hasNativeAdAdapter, showNativeRewarded, unregisterNativeAdAdapter } from '../nativeAds';

function fakeAdMob(events: string[]): AdMobSdk {
  return {
    RewardedAdEventType: { LOADED: 'loaded', EARNED_REWARD: 'earned' },
    AdEventType: { CLOSED: 'closed', ERROR: 'error' },
    RewardedAd: {
      createForAdRequest: () => {
        const l: Record<string, (a?: unknown) => void> = {};
        return {
          addAdEventListener: (t, fn) => ((l[t] = fn), () => undefined),
          load: () => events.forEach((e) => setTimeout(() => l[e]?.(new Error('x')), 0)),
          show: () => undefined,
        };
      },
    },
  };
}

describe('ad SDK adapters', () => {
  it('admob: rewarded only when the reward was earned before close', async () => {
    expect((await createAdMobAdapter(fakeAdMob(['loaded', 'earned', 'closed']), 'u').showRewarded()).rewarded).toBe(true);
    expect((await createAdMobAdapter(fakeAdMob(['loaded', 'closed']), 'u').showRewarded()).rewarded).toBe(false);
  });
  it('admob: rejects on load error', async () => {
    await expect(createAdMobAdapter(fakeAdMob(['error']), 'u').showRewarded()).rejects.toBeTruthy();
  });
  it('tapsell sends the suggestionId; adivery sends the rewarded event', async () => {
    expect(await createTapsellAdapter({ showRewarded: async () => ({ rewarded: true, id: 's1' }) }).showRewarded()).toEqual({
      rewarded: true,
      payload: { suggestionId: 's1' },
    });
    expect((await createAdiveryAdapter({ showRewarded: async () => ({ rewarded: true }) }).showRewarded()).payload).toEqual({
      event: 'rewarded',
    });
    expect((await createAdiveryAdapter({ showRewarded: async () => ({ rewarded: false }) }).showRewarded()).rewarded).toBe(false);
  });
  it('registerAdSdks registers only what the build ships', async () => {
    const ids = registerAdSdks({ tapsell: { showRewarded: async () => ({ rewarded: true, id: 'z' }) } });
    expect(ids).toEqual(['tapsell']);
    expect(hasNativeAdAdapter('tapsell')).toBe(true);
    expect(hasNativeAdAdapter('admob')).toBe(false);
    expect(await showNativeRewarded('tapsell')).toEqual({ suggestionId: 'z' });
    unregisterNativeAdAdapter('tapsell');
  });
});

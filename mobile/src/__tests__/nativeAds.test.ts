import { hasNativeAdAdapter, registerNativeAdAdapter, showNativeRewarded, unregisterNativeAdAdapter } from '../nativeAds';

afterEach(() => unregisterNativeAdAdapter('tapsell'));

describe('native ad bridge', () => {
  it('returns null when no adapter is registered', async () => {
    expect(hasNativeAdAdapter('tapsell')).toBe(false);
    expect(await showNativeRewarded('tapsell')).toBeNull();
  });
  it('passes the network proof through only when the reward was earned', async () => {
    registerNativeAdAdapter('tapsell', { showRewarded: async () => ({ rewarded: true, payload: { suggestionId: 's1' } }) });
    expect(await showNativeRewarded('tapsell')).toEqual({ suggestionId: 's1' });
    registerNativeAdAdapter('tapsell', { showRewarded: async () => ({ rewarded: false, payload: { suggestionId: 's2' } }) });
    expect(await showNativeRewarded('tapsell')).toBeNull();
  });
  it('treats an SDK failure as no reward', async () => {
    registerNativeAdAdapter('tapsell', { showRewarded: async () => { throw new Error('no fill'); } });
    expect(await showNativeRewarded('tapsell')).toBeNull();
  });
});

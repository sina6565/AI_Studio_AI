import { bootAdSdks } from '../adBoot';
import { hasNativeAdAdapter, unregisterNativeAdAdapter } from '../nativeAds';

describe('bootAdSdks', () => {
  it('registers nothing without modules', () => {
    expect(bootAdSdks({}, { tapsellZoneId: 'z', admobRewardedUnit: 'u' })).toEqual([]);
  });
  it('needs both module and public id', () => {
    const sdk = { requestRewardedAd: jest.fn(), showRewardedAd: jest.fn() };
    expect(bootAdSdks({ tapsellMediation: sdk }, {})).toEqual([]);
    expect(bootAdSdks({ tapsellMediation: sdk }, { tapsellZoneId: 'zone' })).toEqual(['tapsell']);
    expect(hasNativeAdAdapter('tapsell')).toBe(true);
    unregisterNativeAdAdapter('tapsell');
  });
  it('registers adivery as given', () => {
    expect(bootAdSdks({ adivery: { showRewarded: async () => ({ rewarded: false }) } }, {})).toEqual(['adivery']);
    unregisterNativeAdAdapter('adivery');
  });
});

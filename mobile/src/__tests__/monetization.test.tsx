import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18n from '../i18n/config';
// jest.mock calls below are hoisted above these imports by babel-jest.
import WorldScreen from '../screens/WorldScreen';
import EarnScreen from '../screens/EarnScreen';
import { nativeSdkAvailable, pickAppProvider } from '../monetization';
import type { AdProviderInfo } from '../services/api';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ authenticated: true, signIn: jest.fn(), signOut: jest.fn() }),
}));

const mockMyPlan = jest.fn();
const mockPlans = jest.fn();
const mockBuyPass = jest.fn();
const mockBalance = jest.fn();
const mockProviders = jest.fn();
const mockStartAd = jest.fn();
const mockCompleteAd = jest.fn();
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  __esModule: true,
  default: {
    getMyPlan: () => mockMyPlan(),
    getPlans: () => mockPlans(),
    buyFeaturePass: (f: string) => mockBuyPass(f),
    getCreditBalance: () => mockBalance(),
    getAdProviders: () => mockProviders(),
    startAd: (...a: unknown[]) => mockStartAd(...a),
    completeAd: (...a: unknown[]) => mockCompleteAd(...a),
    getGameGenres: async () => [],
  },
}));

const nav = () => ({ navigate: jest.fn(), setParams: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) });
const devMock = { id: 'dev-mock', region: 'dev', platforms: ['web', 'android', 'ios'], verification: 'mock', enabled: true };
const plans = { gatingEnabled: true, purchasesAvailable: false, featurePass: { enabled: true, costCredits: 30, hours: 24 } };

beforeEach(async () => {
  jest.clearAllMocks();
  mockPlans.mockResolvedValue(plans);
  mockBalance.mockResolvedValue({ balance: 40, dailyGrant: { amount: 20, cap: 100, grantedToday: 20 }, ads: { todayCount: 0, dailyCap: 10, rewardCredits: 5 }, enforcement: false });
  mockProviders.mockResolvedValue({ providers: [devMock, { id: 'tapsell', region: 'iran', platforms: ['android'], verification: 'server', enabled: false }], rewardCredits: 5, dailyCap: 10, minWatchSeconds: 0 });
  await i18n.changeLanguage('en');
});

describe('ad network choice', () => {
  const tapsell: AdProviderInfo = { id: 'tapsell', region: 'iran', platforms: ['android'], verification: 'server', enabled: true };
  const admob: AdProviderInfo = { id: 'admob', region: 'international', platforms: ['android', 'ios'], verification: 'server', enabled: true };
  it('prefers Tapsell, then AdMob, but only when the native SDK is in the build', () => {
    expect(pickAppProvider([admob, tapsell, devMock as never], 'android', { TapsellPlus: {} })?.id).toBe('tapsell');
    expect(pickAppProvider([admob, tapsell], 'android', { RNGoogleMobileAdsModule: {} })?.id).toBe('admob');
    expect(pickAppProvider([admob, tapsell, devMock as never], 'android', {})?.id).toBe('dev-mock');
    expect(pickAppProvider([tapsell], 'ios', { TapsellPlus: {} })).toBeUndefined();
    expect(nativeSdkAvailable('dev-mock', {})).toBe(true);
  });
});

describe('Plus lock (mobile)', () => {
  it('seals the Game world for free users and opens it with a credit pass', async () => {
    mockMyPlan.mockResolvedValueOnce({ plan: 'free', entitlements: { game_build: false }, gatingEnabled: true });
    const navigation = nav();
    await render(<WorldScreen navigation={navigation as never} route={{ key: 'w', name: 'World', params: { world: 'game' } } as never} />);
    expect(await screen.findByTestId('plus-lock')).toBeTruthy();
    expect(screen.getByText('The Game World is part of SINA Plus')).toBeTruthy();
    expect(screen.queryByTestId('world-builder')).toBeNull();
    await fireEvent.press(screen.getByTestId('plus-lock-ads'));
    expect(navigation.navigate).toHaveBeenCalledWith('Earn', { unlock: 'game_build' });
    mockBuyPass.mockResolvedValue({ pass: { feature: 'game_build' }, charged: 30, balance: 10 });
    mockMyPlan.mockResolvedValueOnce({ plan: 'free', entitlements: { game_build: true }, gatingEnabled: true });
    await fireEvent.press(screen.getByTestId('plus-lock-pass'));
    await waitFor(() => expect(screen.getByTestId('world-builder')).toBeTruthy());
    expect(mockBuyPass).toHaveBeenCalledWith('game_build');
  });

  it('leaves free worlds (Audio) open', async () => {
    mockMyPlan.mockResolvedValue({ plan: 'free', entitlements: { game_build: false }, gatingEnabled: true });
    await render(<WorldScreen navigation={nav() as never} route={{ key: 'w', name: 'World', params: { world: 'audio' } } as never} />);
    await waitFor(() => expect(mockMyPlan).toHaveBeenCalled());
    expect(screen.queryByTestId('plus-lock')).toBeNull();
    // the world keeps its own identity (sector code)
    expect(screen.getByTestId('world-sector')).toHaveTextContent('S-04');
  });
});

describe('Earn screen', () => {
  it('pays out after the test ad and lists Iranian and international networks', async () => {
    mockMyPlan.mockResolvedValue({ plan: 'free', entitlements: {}, gatingEnabled: true, passes: [] });
    mockStartAd.mockResolvedValue({ sessionId: 's1', nonce: 'n1', provider: 'dev-mock', minWatchSeconds: 1, reward: 5, customData: '' });
    mockCompleteAd.mockResolvedValue({ credited: 5, balance: 45 });
    await render(<EarnScreen navigation={nav() as never} route={{ key: 'e', name: 'Earn', params: { unlock: 'website_build' } } as never} />);
    await waitFor(() => expect(screen.getByTestId('earn-balance')).toHaveTextContent('40'));
    expect(screen.getByTestId('earn-network-tapsell')).toHaveTextContent(/Tapsell/);
    expect(screen.getByTestId('earn-network-adivery')).toHaveTextContent(/Adivery/);
    expect(screen.getByTestId('earn-network-admob')).toHaveTextContent(/AdMob/);
    await fireEvent.press(screen.getByTestId('earn-watch'));
    expect(await screen.findByTestId('earn-test-ad')).toBeTruthy();
    expect(mockStartAd).toHaveBeenCalledWith('dev-mock', 'unlock_website_build');
    await waitFor(() => expect(mockCompleteAd).toHaveBeenCalledWith('s1', 'n1', { mockCompleted: true }), { timeout: 6000 });
    expect(await screen.findByText('Thanks! 5 credits were added.')).toBeTruthy();
  }, 15000);
});

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import i18n from '../i18n/config';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';
// jest.mock calls below are hoisted above these imports by babel-jest.
import { AppState, Linking } from 'react-native';
import PlusScreen, { formatPrice } from '../screens/PlusScreen';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ authenticated: true, signIn: jest.fn(), signOut: jest.fn() }),
}));

const mockPricing = jest.fn();
const mockPlans = jest.fn();
const mockMyPlan = jest.fn();
const mockCheckout = jest.fn();
const mockConfirm = jest.fn();
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  __esModule: true,
  default: {
    getPricing: (l: string) => mockPricing(l),
    getPlans: () => mockPlans(),
    getMyPlan: () => mockMyPlan(),
    checkout: (...a: unknown[]) => mockCheckout(...a),
    confirmMockPayment: (r: string) => mockConfirm(r),
  },
}));

const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) });
const q = (w: number, g: number, e: number, c: number, img: number) => ({
  websites: w, games: g, website_exports: e, game_exports: e, apk_exports: e, characters_3d: c,
  images: img, music: img * 0.3, tts_minutes: img * 0.6, assets_3d: img / 10, storyboards: img / 20,
});
function pricing(currency: 'USD' | 'IRT', promo: boolean) {
  const list = currency === 'USD' ? [1000, 2500, 10000] : [1_500_000, 3_500_000, 7_000_000];
  const quotas = [q(2, 1, 1, 1, 100), q(5, 3, 2, 3, 300), q(10, 5, 5, 5, 1000)];
  return {
    currency,
    promo: { active: promo, percent: 50, start: '', end: '', label: { fa: 'تخفیف ۵۰٪ سال نو', en: 'New Year 50% off' } },
    plans: (['plus_monthly', 'plus_quarterly', 'plus_yearly'] as const).map((id, i) => ({
      id,
      months: [1, 3, 12][i],
      price: { currency, amount: promo ? list[i] / 2 : list[i], original: list[i], discounted: promo },
      quotas: quotas[i],
    })),
    plusOnly: ['apk_export', 'website_build', 'character_3d'],
  };
}

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockMyPlan.mockResolvedValue({ plan: 'free', entitlements: {}, gatingEnabled: true });
  mockPlans.mockResolvedValue({ gatingEnabled: true, purchasesAvailable: false, gateways: [] });
  await i18n.changeLanguage('en');
});

describe('SINA Plus screen', () => {
  it('has the same plusPricing keys in English and Persian', () => {
    expect(keys((fa as any).plusPricing).sort()).toEqual(keys((en as any).plusPricing).sort());
  });

  it('shows the three plans with the New Year promo and a coming-soon purchase', async () => {
    mockPricing.mockResolvedValue(pricing('USD', true));
    await render(<PlusScreen navigation={nav() as never} route={{ key: 'p', name: 'Plus' } as never} />);
    expect(await screen.findByTestId('plus-promo')).toBeTruthy();
    expect(mockPricing).toHaveBeenCalledWith('en');
    expect(screen.getAllByText('$50').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$100').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$12.50').length).toBeGreaterThan(0);
    expect(screen.getAllByText(en.plusPricing.comingSoon).length).toBe(3);
    expect(screen.getAllByTestId('plus-badge').length).toBeGreaterThanOrEqual(6);
  });

  it('shows toman in Persian', async () => {
    await i18n.changeLanguage('fa');
    mockPricing.mockResolvedValue(pricing('IRT', false));
    await render(<PlusScreen navigation={nav() as never} route={{ key: 'p', name: 'Plus' } as never} />);
    await waitFor(() => expect(mockPricing).toHaveBeenCalledWith('fa'));
    expect((await screen.findAllByText(formatPrice('IRT', 1_500_000, true))).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('plus-promo')).toBeNull();
    expect(screen.getAllByText('به‌زودی پرداخت فعال می‌شود').length).toBe(3);
  });

  it('buys through the dev mock gateway only when it is enabled', async () => {
    mockPricing.mockResolvedValue(pricing('USD', false));
    mockPlans.mockResolvedValue({ gatingEnabled: true, purchasesAvailable: true, gateways: [{ id: 'mock', region: 'dev', configured: true, implemented: true }] });
    mockCheckout.mockResolvedValue({ gateway: 'mock', redirectUrl: '/plus?mockCheckout=mock_x', reference: 'mock_x' });
    mockConfirm.mockResolvedValue({ plan: 'plus', planId: 'plus_yearly' });
    await render(<PlusScreen navigation={nav() as never} route={{ key: 'p', name: 'Plus' } as never} />);
    await waitFor(() => expect(screen.getAllByText(en.plusPricing.buy).length).toBe(3));
    fireEvent.press(screen.getByTestId('buy-plus_yearly'));
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledWith('mock_x'));
    expect(mockCheckout).toHaveBeenCalledWith('mock', 'plus_yearly');
  });

  it('opens the Zarinpal page and re-reads the plan when the app returns', async () => {
    mockPricing.mockResolvedValue(pricing('IRT', false));
    mockPlans.mockResolvedValue({ gatingEnabled: true, purchasesAvailable: true, gateways: [{ id: 'zarinpal', region: 'ir', configured: true, implemented: true }] });
    mockCheckout.mockResolvedValue({ gateway: 'zarinpal', redirectUrl: 'https://pay.example/StartPay/A1', reference: 'A1' });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    let onChange: (s: string) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => {
      onChange = cb;
      return { remove: jest.fn() };
    }) as never);
    await render(<PlusScreen navigation={nav() as never} route={{ key: 'p', name: 'Plus' } as never} />);
    await waitFor(() => expect(screen.getAllByText(en.plusPricing.buy).length).toBe(3));
    fireEvent.press(screen.getByTestId('buy-plus_monthly'));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://pay.example/StartPay/A1'));
    const before = mockMyPlan.mock.calls.length;
    mockMyPlan.mockResolvedValue({ plan: 'plus', planId: 'plus_monthly', entitlements: {}, gatingEnabled: true });
    onChange('active');
    await waitFor(() => expect(mockMyPlan.mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByText(en.plusPricing.activated)).toBeTruthy();
  });

  it('formats prices', () => {
    expect(formatPrice('USD', 1250, false)).toBe('$12.50');
    expect(formatPrice('USD', 500, false)).toBe('$5');
  });
});

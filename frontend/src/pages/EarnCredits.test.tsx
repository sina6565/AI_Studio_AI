// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import en from '../i18n/locales/en.json';
import fa from '../i18n/locales/fa.json';
import EarnCredits, { pickWebProvider } from './EarnCredits';
import Plus from './Plus';

const { getTokenMock, api } = vi.hoisted(() => ({
  getTokenMock: vi.fn(),
  api: {
    balance: vi.fn(),
    history: vi.fn(),
    providers: vi.fn(),
    startAd: vi.fn(),
    completeAd: vi.fn(),
    plans: vi.fn(),
    myPlan: vi.fn(),
    buyPass: vi.fn(),
  },
}));

vi.mock('../services/api', () => ({ default: { getToken: getTokenMock } }));
vi.mock('../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../services/credits')>('../services/credits');
  return { ...actual, creditsApi: api };
});

const balance = (n: number, today = 0) => ({
  balance: n,
  lifetimeEarned: n,
  lifetimeSpent: 0,
  dailyGrant: { amount: 20, cap: 100, grantedToday: 20 },
  ads: { todayCount: today, dailyCap: 10, rewardCredits: 5 },
  enforcement: false,
});

const devMock = { id: 'dev-mock', region: 'dev', platforms: ['web'], verification: 'mock', enabled: true, clientConfig: { simulatedSeconds: 2 } };

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('monetization i18n', () => {
  it('has the same monetization keys in English and Persian', () => {
    const enKeys = keys((en as any).monetization).sort();
    const faKeys = keys((fa as any).monetization).sort();
    expect(faKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(60);
  });
});

describe('EarnCredits', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    getTokenMock.mockReturnValue('token');
    api.balance.mockResolvedValue(balance(20));
    api.history.mockResolvedValue([{ id: 't1', type: 'daily_grant', amount: 20, balanceAfter: 20, createdAt: '2026-12-10T08:00:00Z' }]);
    api.providers.mockResolvedValue({ providers: [devMock, { id: 'yektanet', region: 'iran', platforms: [], verification: 'none', enabled: false }], rewardCredits: 5, dailyCap: 10, minWatchSeconds: 1 });
    api.startAd.mockResolvedValue({ sessionId: 's1', nonce: 'n1', provider: 'dev-mock', expiresAt: '', minWatchSeconds: 1, reward: 5, customData: 's1.n1' });
    api.completeAd.mockResolvedValue({ credited: 5, balance: 25 });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('asks guests to sign in without calling the API', () => {
    getTokenMock.mockReturnValue(null);
    render(<MemoryRouter><EarnCredits /></MemoryRouter>);
    expect(screen.getByText(en.monetization.earn.signIn)).toBeInTheDocument();
    expect(api.balance).not.toHaveBeenCalled();
  });

  it('shows the balance and history, and pays out after the simulated ad', async () => {
    render(<MemoryRouter><EarnCredits /></MemoryRouter>);
    expect(await screen.findByTestId('credit-balance')).toHaveTextContent('20');
    expect(screen.getByText(en.monetization.tx.daily_grant)).toBeInTheDocument();
    api.balance.mockResolvedValue(balance(25, 1));
    fireEvent.click(screen.getByTestId('watch-ad'));
    await waitFor(() => expect(api.startAd).toHaveBeenCalledWith('dev-mock'));
    expect(await screen.findByTestId('mock-countdown')).toBeInTheDocument();
    await waitFor(() => expect(api.completeAd).toHaveBeenCalledWith('s1', 'n1', { mockCompleted: true }), { timeout: 4000 });
    expect(await screen.findByText('Thanks! 5 credits were added.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('credit-balance')).toHaveTextContent('25'));
  });

  it('gives no reward when the simulated ad is closed early', async () => {
    render(<MemoryRouter><EarnCredits /></MemoryRouter>);
    fireEvent.click(await screen.findByTestId('watch-ad'));
    await screen.findByTestId('mock-countdown');
    await act(async () => {
      fireEvent.click(screen.getByText(en.monetization.earn.skip));
    });
    expect(await screen.findByText(en.monetization.earn.skipped)).toBeInTheDocument();
    expect(api.completeAd).not.toHaveBeenCalled();
  });

  it('disables the button at the daily cap and renders in Persian', async () => {
    api.balance.mockResolvedValue(balance(30, 10));
    await i18n.changeLanguage('fa');
    render(<MemoryRouter><EarnCredits /></MemoryRouter>);
    expect(await screen.findByTestId('watch-ad')).toBeDisabled();
    expect(screen.getByText(fa.monetization.earn.title)).toBeInTheDocument();
    expect(screen.getAllByText(fa.monetization.errors.AD_DAILY_CAP).length).toBeGreaterThan(0);
  });

  it('lists the ad networks (Iranian + international) and sells a Plus pass for credits', async () => {
    await i18n.changeLanguage('en');
    getTokenMock.mockReturnValue('token');
    api.balance.mockResolvedValue(balance(40));
    api.history.mockResolvedValue([]);
    api.providers.mockResolvedValue({ providers: [devMock, { id: 'tapsell', region: 'iran', platforms: ['android'], verification: 'server', enabled: false }, { id: 'admob', region: 'international', platforms: ['android', 'ios'], verification: 'server', enabled: false }], rewardCredits: 5, dailyCap: 10, minWatchSeconds: 0 });
    api.plans.mockResolvedValue({ plans: [], gatingEnabled: true, purchasesAvailable: false, featurePass: { enabled: true, costCredits: 30, hours: 24 } });
    api.myPlan.mockResolvedValue({ plan: 'free', entitlements: {}, gatingEnabled: true, passes: [] });
    api.buyPass.mockResolvedValue({ pass: { feature: 'website_build', expiresAt: new Date(Date.now() + 86400000).toISOString() }, charged: 30, balance: 10 });
    render(<MemoryRouter initialEntries={['/earn-credits?unlock=website_build']}><EarnCredits /></MemoryRouter>);
    expect(await screen.findByTestId('network-tapsell')).toHaveTextContent('Tapsell');
    expect(screen.getByTestId('network-admob')).toHaveTextContent('Google AdMob');
    expect(screen.getByTestId('network-adivery')).toHaveTextContent('Adivery');
    const card = screen.getByTestId('pass-website_build');
    expect(card.className).toMatch(/is-target/);
    fireEvent.click(within(card).getByRole('button'));
    await waitFor(() => expect(api.buyPass).toHaveBeenCalledWith('website_build'));
    expect(await screen.findByText('Website Builder is open for you. Have fun!')).toBeInTheDocument();
  });

  it('prefers AdSense H5 over the dev mock and ignores non-web providers', () => {
    const h5 = { ...devMock, id: 'adsense-h5', verification: 'client' } as any;
    const tapsell = { ...devMock, id: 'tapsell', platforms: ['android'] } as any;
    expect(pickWebProvider([devMock as any, h5, tapsell])?.id).toBe('adsense-h5');
    expect(pickWebProvider([tapsell])).toBeUndefined();
  });
});

describe('Plus page', () => {
  afterEach(() => cleanup());
  it('compares Free and Plus with an honest coming-soon purchase', async () => {
    await i18n.changeLanguage('en');
    getTokenMock.mockReturnValue('token');
    api.plans.mockResolvedValue({ plans: [], gatingEnabled: false, purchasesAvailable: false });
    api.myPlan.mockResolvedValue({ plan: 'free', entitlements: {}, gatingEnabled: false });
    render(<MemoryRouter><Plus /></MemoryRouter>);
    expect(screen.getByTestId('plus-buy')).toBeDisabled();
    expect(screen.getByTestId('plus-buy')).toHaveTextContent(en.monetization.plus.comingSoon);
    expect(await screen.findByText(en.monetization.plus.betaOpen)).toBeInTheDocument();
    expect(await screen.findByText(en.monetization.plus.current)).toBeInTheDocument();
  });
});

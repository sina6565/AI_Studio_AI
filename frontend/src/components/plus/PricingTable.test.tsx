// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n/config';
import en from '../../i18n/locales/en.json';
import fa from '../../i18n/locales/fa.json';
import PricingTable, { formatPrice } from './PricingTable';

const { api } = vi.hoisted(() => ({ api: { pricing: vi.fn(), checkout: vi.fn() } }));
vi.mock('../../services/api', () => ({ default: { getToken: () => 'token', confirmMockPayment: vi.fn() } }));
vi.mock('../../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../../services/credits')>('../../services/credits');
  return { ...actual, creditsApi: api };
});

const quotas = (w: number, g: number, e: number, c: number, img: number) => ({
  websites: w, games: g, website_exports: e, game_exports: e, apk_exports: e, characters_3d: c,
  images: img, music: img * 0.3, tts_minutes: img * 0.6, assets_3d: img / 10, storyboards: img / 20,
});

function pricing(currency: 'USD' | 'IRT', promo: boolean) {
  const list = currency === 'USD' ? [2000, 5000, 10000] : [1_500_000, 3_500_000, 7_000_000];
  const ids = ['plus_monthly', 'plus_quarterly', 'plus_yearly'] as const;
  const q = [quotas(2, 1, 1, 1, 100), quotas(5, 3, 2, 3, 300), quotas(10, 5, 5, 5, 1000)];
  return {
    currency,
    promo: { active: promo, percent: 50, start: '', end: '', label: { fa: 'تخفیف ۵۰٪ سال نو', en: 'New Year 50% off' } },
    plans: ids.map((id, i) => {
      const price = { currency, amount: promo ? list[i] / 2 : list[i], original: list[i], discounted: promo };
      return { id, months: [1, 3, 12][i], price, prices: { USD: price, IRT: price }, quotas: q[i] };
    }),
    plusOnly: ['website_build', 'game_build', 'character_3d'],
    proposedMetrics: [],
    videoRender: 'needs_gpu',
  };
}

const closedInfo = { plans: [], gatingEnabled: true, purchasesAvailable: false, gateways: [{ id: 'zarinpal', region: 'iran', configured: false, implemented: true }] };

beforeEach(() => {
  api.pricing.mockReset();
  localStorage.clear();
});
afterEach(() => cleanup());

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

describe('Plus pricing table', () => {
  it('has the same plusPricing keys in English and Persian', () => {
    expect(keys((fa as any).plusPricing).sort()).toEqual(keys((en as any).plusPricing).sort());
  });

  it('shows USD with the New Year promo struck through, quotas, Plus badges and a coming-soon buy', async () => {
    await i18n.changeLanguage('en');
    api.pricing.mockResolvedValue(pricing('USD', true));
    render(<MemoryRouter><PricingTable info={closedInfo as any} /></MemoryRouter>);
    expect(await screen.findByTestId('plus-promo')).toHaveTextContent('New Year 50% off');
    expect(api.pricing).toHaveBeenCalledWith('en', 'international');
    const yearly = screen.getByTestId('plan-plus_yearly');
    expect(within(yearly).getByText('$100')).toBeInTheDocument();
    expect(within(yearly).getByText('$50')).toBeInTheDocument();
    expect(within(screen.getByTestId('plan-plus_quarterly')).getByText('$25')).toBeInTheDocument();
    expect(within(screen.getByTestId('plan-plus_quarterly')).getByText('$50')).toBeInTheDocument();
    expect(within(screen.getByTestId('plan-plus_monthly')).getByText('$10')).toBeInTheDocument();
    expect(within(screen.getByTestId('plan-plus_monthly')).getByText('$20')).toBeInTheDocument();
    expect(screen.getByTestId('plan-free')).toBeInTheDocument();
    expect(screen.getByTestId('buy-plus_monthly')).toBeDisabled();
    expect(screen.getByTestId('buy-plus_monthly')).toHaveTextContent(en.plusPricing.comingSoon);
    const table = screen.getByTestId('plus-compare');
    // Plus-only builders (owner rule 2026-12-23): websites, games, 3D characters.
    for (const m of ['websites', 'games', 'characters_3d'] as const) {
      expect(within(table).getByText(en.plusPricing.metrics[m]).parentElement!.querySelector('[data-testid="plus-badge"]')).not.toBeNull();
    }
    expect(within(table).getByText(en.plusPricing.metrics.images).parentElement!.querySelector('[data-testid="plus-badge"]')).toBeNull();
    expect(within(table).getByText(en.plusPricing.needsGpu)).toBeInTheDocument();
  });

  it('shows toman in Persian and no promo label once the promo has ended', async () => {
    await i18n.changeLanguage('fa');
    api.pricing.mockResolvedValue(pricing('IRT', false));
    render(<MemoryRouter><PricingTable info={closedInfo as any} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('plan-plus_monthly')).toBeInTheDocument());
    expect(api.pricing).toHaveBeenCalledWith('fa', 'iran');
    expect(screen.queryByTestId('plus-promo')).toBeNull();
    expect(within(screen.getByTestId('plan-plus_monthly')).getByText('۱٬۵۰۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByTestId('buy-plus_yearly')).toHaveTextContent('به‌زودی پرداخت فعال می‌شود');
    await i18n.changeLanguage('en');
  });

  it('enables buying only when a gateway is live (e.g. the dev mock)', async () => {
    await i18n.changeLanguage('en');
    api.pricing.mockResolvedValue(pricing('USD', false));
    const info = { ...closedInfo, purchasesAvailable: true, gateways: [{ id: 'mock', region: 'dev', configured: true, implemented: true }] };
    render(<MemoryRouter><PricingTable info={info as any} /></MemoryRouter>);
    expect(await screen.findByTestId('buy-plus_quarterly')).toBeEnabled();
  });

  it('has a region switch: English defaults to International (USD), and Iran switches to toman and is remembered', async () => {
    await i18n.changeLanguage('en');
    api.pricing.mockImplementation(async (_l: string, region: string) => pricing(region === 'iran' ? 'IRT' : 'USD', true));
    render(<MemoryRouter><PricingTable info={closedInfo as any} /></MemoryRouter>);
    expect(await screen.findByTestId('region-international')).toHaveAttribute('aria-checked', 'true');
    expect(within(await screen.findByTestId('plan-plus_monthly')).getByText('$10')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('region-iran'));
    await waitFor(() => expect(within(screen.getByTestId('plan-plus_monthly')).getByText('750,000 Toman')).toBeInTheDocument());
    expect(within(screen.getByTestId('plan-plus_monthly')).getByText('1,500,000 Toman')).toBeInTheDocument();
    expect(api.pricing).toHaveBeenLastCalledWith('en', 'iran');
    expect(localStorage.getItem('sina-pricing-region')).toBe('iran');
    expect(screen.getByTestId('region-note')).toHaveTextContent('Zarinpal');
  });

  it('Persian defaults to Iran (toman) and can switch to International (USD)', async () => {
    await i18n.changeLanguage('fa');
    api.pricing.mockImplementation(async (_l: string, region: string) => pricing(region === 'iran' ? 'IRT' : 'USD', true));
    render(<MemoryRouter><PricingTable info={closedInfo as any} /></MemoryRouter>);
    expect(await screen.findByTestId('region-iran')).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(within(screen.getByTestId('plan-plus_monthly')).getByText('۷۵۰٬۰۰۰ تومان')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('region-international'));
    await waitFor(() => expect(api.pricing).toHaveBeenLastCalledWith('fa', 'international'));
    await waitFor(() => expect(within(screen.getByTestId('plan-plus_yearly')).getByText(formatPrice({ currency: 'USD', value: 5000 }, true))).toBeInTheDocument());
    await i18n.changeLanguage('en');
  });

  it('formats prices per currency', () => {
    expect(formatPrice({ currency: 'USD', value: 1000 }, false)).toBe('$10');
    expect(formatPrice({ currency: 'USD', value: 2500 }, false)).toBe('$25');
    expect(formatPrice({ currency: 'USD', value: 1250 }, false)).toBe('$12.50');
    expect(formatPrice({ currency: 'IRT', value: 750_000 }, false)).toBe('750,000 Toman');
  });
});

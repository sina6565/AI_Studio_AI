// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../../i18n/config';
import { AdGateNote, adGateErrorCode, useAdGate, type AdGateState } from './useAdGate';
import CreditCost from './CreditCost';

const { api } = vi.hoisted(() => ({
  api: { policy: vi.fn(), myPlan: vi.fn(), providers: vi.fn(), startAd: vi.fn(), completeAd: vi.fn() },
}));
vi.mock('../../services/api', () => ({ default: { getToken: () => 'token' } }));
vi.mock('../../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../../services/credits')>('../../services/credits');
  return { ...actual, creditsApi: api };
});

let state: AdGateState;
const Probe: React.FC = () => {
  state = useAdGate('video_generation');
  return <AdGateNote gate={state} />;
};
const policy = (adGateEnabled: boolean) => ({ plusOnly: [], adGated: [], costs: {}, flags: { plusGatingEnabled: true, adGateEnabled, adGateExemptPlus: true, creditsEnforced: false } });

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

describe('video ad gate (web)', () => {
  it('free user: plays the ad on the gate placement and returns the one-time token', async () => {
    api.policy.mockResolvedValue(policy(true));
    api.myPlan.mockResolvedValue({ plan: 'free', entitlements: {}, gatingEnabled: true });
    api.providers.mockResolvedValue({ providers: [{ id: 'dev-mock', enabled: true, platforms: ['web'], region: 'dev', verification: 'mock' }] });
    api.startAd.mockResolvedValue({ sessionId: 's-1', nonce: 'n-1', minWatchSeconds: 0, provider: 'dev-mock' });
    api.completeAd.mockResolvedValue({ credited: 0, balance: 0, adGateToken: 's-1.n-1' });
    render(<MemoryRouter><Probe /></MemoryRouter>);
    await waitFor(() => expect(state.required).toBe(true));
    expect(screen.getByTestId('adgate-step')).toHaveTextContent('Watch an ad to generate');
    const pending = state.run();
    // the development test ad counts down on screen, then the server verifies it
    expect(await screen.findByRole('status')).toHaveTextContent(/Ad playing/);
    const token = await pending;
    expect(api.startAd).toHaveBeenCalledWith('dev-mock', 'gate:video_generation');
    expect(api.completeAd).toHaveBeenCalledWith('s-1', 'n-1', { mockCompleted: true });
    expect(token).toBe('s-1.n-1');
  });

  it('Plus user (exempt) and gate off: no ad', async () => {
    api.policy.mockResolvedValue(policy(true));
    api.myPlan.mockResolvedValue({ plan: 'plus', entitlements: {}, gatingEnabled: true });
    render(<MemoryRouter><Probe /></MemoryRouter>);
    await waitFor(() => expect(state.required).toBe(false));
    expect(screen.getByTestId('adgate-exempt')).toBeInTheDocument();
    await expect(state.run()).resolves.toBeNull();
    expect(api.startAd).not.toHaveBeenCalled();
  });

  it('recognises the server ad-gate errors', () => {
    expect(adGateErrorCode({ code: 'AD_REQUIRED' })).toBe('AD_REQUIRED');
    expect(adGateErrorCode({ response: { data: { error: { code: 'AD_GATE_USED' } } } })).toBe('AD_GATE_USED');
    expect(adGateErrorCode({ code: 'PLUS_REQUIRED' })).toBeNull();
  });

  it('shows a free feature’s credit price with the earn-by-ads link', () => {
    render(<MemoryRouter><CreditCost jobType="video_generation" /></MemoryRouter>);
    expect(screen.getByTestId('credit-cost-video_generation')).toHaveTextContent('10 credits');
    expect(screen.getByRole('link', { name: /earn credits by watching an ad/i })).toHaveAttribute('href', '/earn-credits');
  });
});

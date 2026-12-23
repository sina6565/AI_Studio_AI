// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../../i18n/config';
import PlusGate from './PlusGate';

const { getTokenMock, api } = vi.hoisted(() => ({
  getTokenMock: vi.fn(() => 'token'),
  api: { myPlan: vi.fn(), plans: vi.fn(), buyPass: vi.fn() },
}));
vi.mock('../../services/api', () => ({ default: { getToken: getTokenMock } }));
vi.mock('../../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../../services/credits')>('../../services/credits');
  return { ...actual, creditsApi: api, notifyCreditsChanged: vi.fn() };
});

const plans = { plans: [], gatingEnabled: true, purchasesAvailable: false, featurePass: { enabled: true, costCredits: 30, hours: 24 } };
const gate = () => render(<MemoryRouter><PlusGate feature="game_build"><p>builder</p></PlusGate></MemoryRouter>);

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('PlusGate', () => {
  it('shows the builder to Plus users and when gating is off', async () => {
    api.plans.mockResolvedValue(plans);
    api.myPlan.mockResolvedValue({ plan: 'free', entitlements: { game_build: true }, gatingEnabled: false });
    gate();
    expect(await screen.findByText('builder')).toBeInTheDocument();
  });

  it('fails open when the plan cannot be read (the server still enforces)', async () => {
    api.plans.mockRejectedValue(new Error('down'));
    api.myPlan.mockRejectedValue(new Error('down'));
    gate();
    expect(await screen.findByText('builder')).toBeInTheDocument();
  });

  it('locks the world for free users with Plus, pass and ads ways in; a pass unlocks it', async () => {
    api.plans.mockResolvedValue(plans);
    api.myPlan.mockResolvedValueOnce({ plan: 'free', entitlements: { game_build: false }, gatingEnabled: true });
    gate();
    expect(await screen.findByTestId('plus-lock')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /game world is part of sina plus/i })).toBeInTheDocument();
    expect(screen.getByTestId('plus-lock-upgrade')).toHaveAttribute('href', '/plus');
    expect(screen.getByTestId('plus-lock-pass')).toHaveTextContent('30 credits');
    expect(screen.queryByText('builder')).toBeNull();
    api.buyPass.mockResolvedValue({ pass: { feature: 'game_build', expiresAt: new Date().toISOString() }, charged: 30, balance: 5 });
    api.myPlan.mockResolvedValueOnce({ plan: 'free', entitlements: { game_build: true }, gatingEnabled: true, passes: [{ feature: 'game_build' }] });
    fireEvent.click(screen.getByTestId('plus-lock-pass'));
    await waitFor(() => expect(screen.getByText('builder')).toBeInTheDocument());
    expect(api.buyPass).toHaveBeenCalledWith('game_build');
  });
});

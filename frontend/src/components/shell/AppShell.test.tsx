// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n/config';
import AppShell from './AppShell';
import { OPEN_AUTH_EVENT } from '../auth/authModal';

const { api, credits } = vi.hoisted(() => ({
  api: { getToken: vi.fn(), getMe: vi.fn(), logout: vi.fn(), clearToken: vi.fn() },
  credits: { balance: vi.fn() },
}));
vi.mock('../../services/api', () => ({ default: api }));
vi.mock('../../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../../services/credits')>('../../services/credits');
  return { ...actual, creditsApi: credits };
});

describe('AppShell', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    api.getMe.mockResolvedValue({ success: true, data: { username: 'sina' } });
    credits.balance.mockResolvedValue({ balance: 42 });
  });
  afterEach(cleanup);

  it('shows navigation, the credits badge and the account menu when signed in', async () => {
    api.getToken.mockReturnValue('tok');
    render(<MemoryRouter initialEntries={['/dashboard']}><AppShell><p>page</p></AppShell></MemoryRouter>);
    expect(await screen.findByTestId('credit-badge')).toHaveTextContent('42');
    expect(screen.getAllByRole('link', { name: /Home/ })[0]).toHaveClass('is-active');
    fireEvent.click(screen.getByTestId('account-button'));
    expect(screen.getByTestId('logout')).toBeInTheDocument();
  });

  it('offers Login (modal) when signed out', () => {
    api.getToken.mockReturnValue(null);
    const listener = vi.fn();
    window.addEventListener(OPEN_AUTH_EVENT, listener);
    render(<MemoryRouter initialEntries={['/earn-credits']}><AppShell><p>page</p></AppShell></MemoryRouter>);
    fireEvent.click(screen.getByTestId('shell-login'));
    expect(listener).toHaveBeenCalled();
    window.removeEventListener(OPEN_AUTH_EVENT, listener);
  });
});

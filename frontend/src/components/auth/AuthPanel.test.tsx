// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n/config';
import AuthPanel, { serverErrorKey } from './AuthPanel';
import AuthModal from './AuthModal';
import { openAuthModal } from './authModal';

const { api } = vi.hoisted(() => ({
  api: {
    getAuthProviders: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    googleLogin: vi.fn(),
    phoneStart: vi.fn(),
    phoneVerify: vi.fn(),
    setToken: vi.fn(),
    getToken: vi.fn(() => null),
  },
}));
vi.mock('../../services/api', () => ({ default: api }));

function renderPanel(props: Partial<React.ComponentProps<typeof AuthPanel>> = {}) {
  const onSuccess = vi.fn();
  render(<MemoryRouter><AuthPanel onSuccess={onSuccess} {...props} /></MemoryRouter>);
  return { onSuccess };
}

describe('AuthPanel', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    api.getAuthProviders.mockResolvedValue({ success: true, data: { email: true, google: null, phone: null } });
    await i18n.changeLanguage('en');
  });
  afterEach(cleanup);

  it('renders the branded panel with Login / Sign Up tabs and an honest Google "soon" button', async () => {
    renderPanel();
    expect(screen.getByText('Welcome to')).toBeInTheDocument();
    expect(screen.getByTestId('tab-login')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('google-soon')).toBeDisabled();
    expect(screen.getByText('Watch Ads & Earn Credits')).toBeInTheDocument();
  });

  it('validates before calling the server', async () => {
    renderPanel();
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(await screen.findAllByText('This field is required.')).toHaveLength(2);
    expect(api.login).not.toHaveBeenCalled();
  });

  it('logs in, stores the token and reports success', async () => {
    api.login.mockResolvedValue({ success: true, data: { token: 'tok', user: { id: 'u1', username: 'sina' } } });
    const { onSuccess } = renderPanel();
    fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'sina@example.com' } });
    fireEvent.change(screen.getByTestId('auth-password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByTestId('auth-submit'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ id: 'u1', username: 'sina' }, false));
    expect(api.login).toHaveBeenCalledWith('sina@example.com', 'secret');
    expect(api.setToken).toHaveBeenCalledWith('tok');
  });

  it('shows a friendly error for wrong credentials', async () => {
    api.login.mockRejectedValue({ response: { status: 401 } });
    renderPanel();
    fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'sina@example.com' } });
    fireEvent.change(screen.getByTestId('auth-password'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(await screen.findByTestId('auth-error')).toHaveTextContent("That email and password don't match.");
  });

  it('requires the terms checkbox and a strong enough password on sign-up', async () => {
    api.register.mockResolvedValue({ success: true, data: { token: 't2', user: { id: 'u2' } } });
    const { onSuccess } = renderPanel({ initialMode: 'signup' });
    fireEvent.change(screen.getByPlaceholderText('e.g. sina_creator'), { target: { value: 'sina_new' } });
    fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByTestId('auth-password'), { target: { value: 'longpass99' } });
    // Create account stays disabled until "I have read and agree…" is ticked.
    expect(screen.getByTestId('auth-submit')).toBeDisabled();
    expect(screen.getByTestId('auth-terms-hint')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(api.register).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('auth-terms'));
    expect(screen.getByTestId('auth-submit')).toBeEnabled();
    fireEvent.click(screen.getByTestId('auth-submit'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ id: 'u2' }, true));
    expect(api.register).toHaveBeenCalledWith('new@example.com', 'sina_new', 'longpass99', true);
  });

  it('shows the phone field with a country picker, marked as coming soon', async () => {
    renderPanel();
    fireEvent.click(screen.getByTestId('method-phone'));
    expect(screen.getByTestId('auth-phone')).toBeInTheDocument();
    expect(screen.getByLabelText('Country code')).toBeInTheDocument();
    expect(screen.getByTestId('auth-submit')).toBeDisabled();
    fireEvent.change(screen.getByTestId('auth-phone'), { target: { value: '۰۹۱۲' } });
    expect(screen.getByTestId('auth-phone')).toHaveValue('0912');
  });

  it('links the agreement checkbox to the Privacy Policy and Terms pages', async () => {
    renderPanel({ initialMode: 'signup' });
    expect(screen.getByTestId('auth-terms')).toBeRequired();
    expect(screen.getByText('I have read and agree to the', { exact: false })).toBeInTheDocument();
    expect(screen.getByTestId('auth-privacy-link')).toHaveAttribute('href', '/privacy');
    expect(screen.getByTestId('auth-terms-link')).toHaveAttribute('href', '/terms');
    expect(screen.getByTestId('auth-agreement-link')).toHaveAttribute('href', '/user-agreement');
    expect(screen.getByTestId('auth-agreement-link')).toHaveTextContent('User Agreement');
    expect(screen.getByTestId('auth-privacy-link')).toHaveAttribute('target', '_blank');
  });

  it('signs up by phone with a one-time code (server in test mode)', async () => {
    api.getAuthProviders.mockResolvedValue({ success: true, data: { email: true, google: null, phone: { mode: 'test' } } });
    api.phoneStart.mockResolvedValue({ success: true, data: { phone: '+989123456789', expiresInSeconds: 300, mode: 'test', devCode: '482913' } });
    api.phoneVerify.mockRejectedValueOnce({ response: { status: 401 } });
    api.phoneVerify.mockResolvedValueOnce({ success: true, data: { token: 'tp', user: { id: 'u3' }, created: true } });
    const { onSuccess } = renderPanel();
    fireEvent.click(screen.getByTestId('method-phone'));
    await waitFor(() => expect(screen.getByTestId('auth-submit')).toHaveTextContent('Send code'));
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'IR+98' } });
    fireEvent.change(screen.getByTestId('auth-phone'), { target: { value: '۰۹۱۲۳۴۵۶۷۸۹' } });
    // phone sign-in can create an account: the agreement is required even on the Login tab
    expect(screen.getByTestId('auth-submit')).toBeDisabled();
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(api.phoneStart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('auth-terms'));
    await waitFor(() => expect(screen.getByTestId('auth-submit')).toBeEnabled());
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(await screen.findByTestId('otp-form')).toBeInTheDocument();
    expect(api.phoneStart).toHaveBeenCalledWith('+989123456789');
    expect(screen.getByTestId('otp-dev')).toHaveTextContent('482913');
    expect(screen.getByTestId('otp-resend')).toBeDisabled();
    expect(screen.getByTestId('otp-verify')).toBeDisabled();
    fireEvent.change(screen.getByTestId('otp-code'), { target: { value: '۱۱۱۱۱۱' } });
    expect(screen.getByTestId('otp-code')).toHaveValue('111111');
    fireEvent.click(screen.getByTestId('otp-verify'));
    expect(await screen.findByTestId('auth-error')).toHaveTextContent('That code is not right');
    fireEvent.change(screen.getByTestId('otp-code'), { target: { value: '482913' } });
    fireEvent.click(screen.getByTestId('otp-verify'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith({ id: 'u3' }, true));
    expect(api.phoneVerify).toHaveBeenLastCalledWith('+989123456789', '482913');
    expect(api.setToken).toHaveBeenCalledWith('tp');
  });

  it('goes back to the number from the code step', async () => {
    api.getAuthProviders.mockResolvedValue({ success: true, data: { email: true, google: null, phone: { mode: 'live' } } });
    api.phoneStart.mockResolvedValue({ success: true, data: { phone: '+14155550100', expiresInSeconds: 300, mode: 'live' } });
    renderPanel({ initialMode: 'signup' });
    fireEvent.click(screen.getByTestId('method-phone'));
    fireEvent.click(screen.getByTestId('auth-terms'));
    await waitFor(() => expect(screen.getByTestId('auth-submit')).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'US+1' } });
    fireEvent.change(screen.getByTestId('auth-phone'), { target: { value: '4155550100' } });
    fireEvent.click(screen.getByTestId('auth-submit'));
    expect(await screen.findByTestId('otp-form')).toBeInTheDocument();
    expect(screen.queryByTestId('otp-dev')).toBeNull();
    fireEvent.click(screen.getByTestId('otp-change'));
    expect(screen.getByTestId('auth-phone')).toBeInTheDocument();
  });

  it('switches to a live Google button when the backend has a client id', async () => {
    api.getAuthProviders.mockResolvedValue({ success: true, data: { email: true, google: { clientId: 'cid' }, phone: null } });
    renderPanel();
    expect(await screen.findByTestId('google-live')).toBeInTheDocument();
  });

  it('renders RTL copy in Persian', async () => {
    await act(async () => { await i18n.changeLanguage('fa'); });
    renderPanel();
    expect(screen.getByText('ادامه با گوگل')).toBeInTheDocument();
    expect(screen.getByTestId('auth-submit')).toHaveTextContent('ادامه');
  });

  it('maps HTTP failures to message keys', () => {
    expect(serverErrorKey({}, 'login')).toBe('authPanel.errors.network');
    expect(serverErrorKey({ response: { status: 409 } }, 'signup')).toBe('authPanel.errors.exists');
    expect(serverErrorKey({ response: { status: 429 } }, 'login')).toBe('authPanel.errors.rateLimited');
    expect(serverErrorKey({ response: { status: 500 } }, 'signup')).toBe('authPanel.errors.signupFailed');
  });
});

describe('AuthModal', () => {
  beforeEach(async () => {
    api.getAuthProviders.mockResolvedValue({ success: true, data: { email: true, google: null, phone: null } });
    await i18n.changeLanguage('en');
  });
  afterEach(cleanup);

  it('opens from anywhere via openAuthModal and closes with Escape', async () => {
    render(<MemoryRouter><AuthModal /></MemoryRouter>);
    expect(screen.queryByTestId('auth-modal')).toBeNull();
    act(() => openAuthModal({ mode: 'signup' }));
    expect(await screen.findByTestId('auth-modal')).toBeInTheDocument();
    expect(screen.getByTestId('tab-signup')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('auth-modal')).toBeNull());
  });
});

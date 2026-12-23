// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/config';
import ExploreMode from './ExploreMode';
import GuestGateModal from './GuestGateModal';
import { OPEN_AUTH_EVENT } from '../components/auth/authModal';

afterEach(() => cleanup());

function renderExplore(campaign: boolean, onRun = vi.fn()) {
  render(
    <MemoryRouter initialEntries={['/studio/audio']}>
      <ExploreMode campaign={campaign}>
        <button type="button" data-guest-action onClick={onRun}>Run</button>
        <button type="button">Next</button>
      </ExploreMode>
      <GuestGateModal campaign={campaign} />
    </MemoryRouter>,
  );
  return onRun;
}

describe('explore mode', () => {
  it('campaign: an action opens "Coming soon — register your email", never runs, and the email form is the only form', () => {
    const run = renderExplore(true);
    expect(screen.getByTestId('explore-mode')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Run'));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveTextContent('Coming soon — register your email for early access');
    expect(screen.getByTestId('guest-gate-waitlist')).toBeInTheDocument();
    expect(screen.getByTestId('waitlist-consent')).toBeInTheDocument();
    expect(screen.queryByTestId('guest-gate-signup')).not.toBeInTheDocument();
  });

  it('non-action buttons keep working (browsing)', () => {
    renderExplore(true);
    fireEvent.click(screen.getByText('Next'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('outside the campaign a guest gets "Sign up free to use this", which opens the sign-up modal', () => {
    const run = renderExplore(false);
    fireEvent.click(screen.getByText('Run'));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveTextContent('Sign up free to use this');
    const auth = vi.fn();
    window.addEventListener(OPEN_AUTH_EVENT, auth);
    fireEvent.click(screen.getByTestId('guest-gate-signup'));
    expect(auth).toHaveBeenCalled();
    expect((auth.mock.calls[0][0] as CustomEvent).detail).toEqual({ mode: 'signup', redirect: '/studio/audio' });
    window.removeEventListener(OPEN_AUTH_EVENT, auth);
  });

  it('shows Persian copy right-to-left', async () => {
    const { setAppLanguage } = await import('../i18n/config');
    await setAppLanguage('fa');
    renderExplore(true);
    fireEvent.click(screen.getByText('Run'));
    expect(screen.getByRole('dialog')).toHaveTextContent('به‌زودی — برای دسترسی زودهنگام ایمیلت را ثبت کن');
    expect(document.documentElement.dir).toBe('rtl');
    await setAppLanguage('en');
  });
});

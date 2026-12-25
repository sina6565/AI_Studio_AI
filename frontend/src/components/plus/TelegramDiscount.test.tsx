// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react';
import i18n from '../../i18n/config';
import en from '../../i18n/locales/en.json';
import fa from '../../i18n/locales/fa.json';

const api = vi.hoisted(() => ({ config: vi.fn(), status: vi.fn(), link: vi.fn() }));
vi.mock('../../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../../services/credits')>('../../services/credits');
  return { ...actual, telegramApi: api };
});

import TelegramDiscount from './TelegramDiscount';

const on = { enabled: true, discountPercent: 50, channelUrl: 'https://t.me/Sina_studio_AI' };

describe('TelegramDiscount', () => {
  afterEach(() => cleanup());
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    api.config.mockReset();
    api.status.mockReset();
    api.link.mockReset();
  });

  it('has the same keys in English and Persian', () => {
    expect(Object.keys((fa as any).telegramDiscount).sort()).toEqual(Object.keys((en as any).telegramDiscount).sort());
  });

  it('renders nothing while the server has no bot', async () => {
    api.config.mockResolvedValue({ enabled: false, discountPercent: 0, channelUrl: '' });
    const { container } = render(<TelegramDiscount loggedIn />);
    await waitFor(() => expect(api.config).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="telegram-discount"]')).toBeNull();
  });

  it('guests see the channel link and a sign-in button', async () => {
    api.config.mockResolvedValue(on);
    render(<TelegramDiscount loggedIn={false} />);
    expect(await screen.findByTestId('telegram-discount')).toBeTruthy();
    expect(screen.getByTestId('telegram-join').getAttribute('href')).toBe('https://t.me/Sina_studio_AI');
    expect(screen.getByTestId('telegram-signin')).toBeTruthy();
    expect(api.status).not.toHaveBeenCalled();
  });

  it('links Telegram through the bot deep link, then shows the active discount', async () => {
    api.config.mockResolvedValue(on);
    api.status.mockResolvedValueOnce({ ...on, linked: false, member: false, eligible: false });
    api.link.mockResolvedValue({ deepLink: 'https://t.me/SinaStudioBot?start=sabc', expiresInSeconds: 900 });
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<TelegramDiscount loggedIn />);
    const button = await screen.findByTestId('telegram-link');
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://t.me/SinaStudioBot?start=sabc', '_blank', 'noopener,noreferrer'));
    api.status.mockResolvedValueOnce({ ...on, linked: true, member: true, eligible: true });
    fireEvent.click(screen.getByTestId('telegram-check'));
    expect(await screen.findByText(/Discount active: 50% off Plus/)).toBeTruthy();
    open.mockRestore();
  });
});

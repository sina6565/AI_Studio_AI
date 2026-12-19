// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n/config';
import Dashboard from './Dashboard';

const { api, credits } = vi.hoisted(() => ({
  api: { getMe: vi.fn(), listJobs: vi.fn(), getToken: vi.fn(() => 'tok') },
  credits: { balance: vi.fn() },
}));
vi.mock('../services/api', () => ({ default: api }));
vi.mock('../services/credits', async () => {
  const actual = await vi.importActual<typeof import('../services/credits')>('../services/credits');
  return { ...actual, creditsApi: credits };
});

const now = '2026-12-14T12:00:00Z';

function renderAt() {
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/website-builder" element={<div data-testid="builder-route" />} />
        <Route path="/studio/audio" element={<div data-testid="audio-route" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Dashboard (app home)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    api.getMe.mockResolvedValue({ success: true, data: { id: 'u1', username: 'sina', email: 's@x.com' } });
    credits.balance.mockResolvedValue({ balance: 120, lifetimeEarned: 120, lifetimeSpent: 0, dailyGrant: { amount: 20, cap: 100, grantedToday: 20 }, ads: { todayCount: 1, dailyCap: 10, rewardCredits: 5 }, enforcement: false });
    api.listJobs.mockResolvedValue({
      success: true,
      data: [
        { id: 'a', type: 'website_build', status: 'processing', priority: 'normal', input: { prompt: 'Rooftop café site' }, progress: { percentage: 40, stage: 'generating_page' }, createdAt: now, updatedAt: now },
        { id: 'b', type: 'game_build', status: 'completed', priority: 'normal', input: { prompt: 'Space runner' }, createdAt: '2026-12-13T12:00:00Z', updatedAt: now },
      ],
    });
  });
  afterEach(cleanup);

  it('greets the user and shows credits, worlds and live job stages', async () => {
    renderAt();
    expect(await screen.findByText('Welcome back, sina')).toBeInTheDocument();
    expect(await screen.findByTestId('home-balance')).toHaveTextContent('120');
    expect(screen.getByTestId('world-game')).toHaveTextContent('Live');
    expect(screen.getByTestId('world-web')).toHaveTextContent('Live');
    expect(screen.getByTestId('world-video')).toHaveTextContent('Live');
    expect(await screen.findByText('Rooftop café site')).toBeInTheDocument();
    expect(screen.getByText('Writing pages…')).toBeInTheDocument();
    expect(screen.getAllByTestId('home-job')[1]).toHaveAttribute('href', '/play/b');
  });

  it('opens every world, including AUDIO, on its own page', async () => {
    renderAt();
    fireEvent.click(await screen.findByTestId('world-audio'));
    expect(await screen.findByTestId('audio-route')).toBeInTheDocument();
  });

  it('sends the one-idea prompt to the website builder', async () => {
    renderAt();
    fireEvent.change(screen.getByTestId('idea-input'), { target: { value: 'A bakery site' } });
    fireEvent.click(screen.getByTestId('idea-web'));
    expect(await screen.findByTestId('builder-route')).toBeInTheDocument();
  });

  it('renders Persian copy', async () => {
    await i18n.changeLanguage('fa');
    renderAt();
    expect(await screen.findByText('خوش برگشتی، sina')).toBeInTheDocument();
    expect(screen.getByTestId('world-web')).toHaveTextContent('وب');
  });
});

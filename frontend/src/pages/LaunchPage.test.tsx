// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/config';
import LaunchPage from './LaunchPage';
import en from '../i18n/locales/campaign.en.json';
import fa from '../i18n/locales/campaign.fa.json';

afterEach(() => cleanup());

const DAY3 = new Date('2026-12-23T12:00:00+03:30');
const renderLaunch = (now = DAY3) => render(<MemoryRouter><LaunchPage now={now} /></MemoryRouter>);

describe('LaunchPage (feature of the day)', () => {
  it('shows 14 day cards: past open, today highlighted, future locked behind a teaser', () => {
    renderLaunch();
    expect(screen.getAllByTestId(/^launch-day-\d+$/)).toHaveLength(14);
    expect(screen.getByTestId('launch-day-1')).toHaveAttribute('data-state', 'past');
    expect(screen.getByTestId('launch-day-3')).toHaveAttribute('data-state', 'today');
    expect(screen.getByTestId('launch-day-3')).toHaveAttribute('aria-current', 'date');
    expect(screen.getByTestId('launch-day-3')).toHaveTextContent('Game Builder: 13 genres from one prompt');
    expect(screen.getByTestId('launch-day-4')).toHaveAttribute('data-state', 'locked');
    expect(screen.getByText('Someone is stepping onto the stage…')).toBeInTheDocument();
    expect(screen.queryByText(/Describe a hero and get a portrait/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('launch-day-4-open')).not.toBeInTheDocument();
    expect(screen.getByTestId('launch-day-3-open')).toHaveAttribute('href', '/studio?type=game');
  });

  it('plays the demo film on day 1 in a vertical phone frame (muted, lazy) and opens it larger on demand', () => {
    renderLaunch();
    const film = screen.getByTestId('launch-day-1-film');
    const video = film.querySelector('video') as HTMLVideoElement;
    expect(video.muted).toBe(true);
    expect(video.getAttribute('preload')).toBe('none');
    fireEvent.click(screen.getByTestId('launch-day-1-open'));
    expect(screen.getByTestId('film-modal')).toBeInTheDocument();
  });

  it('has the launch hero with countdown and the early-access form', () => {
    renderLaunch();
    expect(screen.getByText('Create without limits.')).toBeInTheDocument();
    expect(screen.getByText('14 days to launch')).toBeInTheDocument();
    expect(screen.getByTestId('launch-countdown')).toBeInTheDocument();
    expect(screen.getByTestId('waitlist-form-launch')).toBeInTheDocument();
  });

  it('switches to Persian (RTL)', async () => {
    renderLaunch();
    fireEvent.click(screen.getAllByRole('button', { name: 'فارسی' })[0]);
    expect(await screen.findByText('بی‌مرز خلق کن.')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
    fireEvent.click(screen.getAllByRole('button', { name: 'EN' })[0]);
  });

  it('campaign dictionaries match in both languages', () => {
    type T = string | { [k: string]: T };
    const keys = (o: T, p = ''): string[] => (typeof o === 'string' ? [p] : Object.entries(o).flatMap(([k, v]) => keys(v, p ? `${p}.${k}` : k)));
    expect(keys(fa as T).sort()).toEqual(keys(en as T).sort());
  });
});

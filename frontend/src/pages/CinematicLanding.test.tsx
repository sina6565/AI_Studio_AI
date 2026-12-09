// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import CinematicLanding from './CinematicLanding';

// The WebGL cosmos is replaced by an inert stand-in; everything else is real.
vi.mock('@/components/cinematic/scene/CosmosScene', () => ({ default: () => <div data-testid="cosmos" /> }));
vi.mock('../components/cinematic/game/GameDiorama', () => ({ default: () => <div data-testid="diorama" /> }));

let reducedMotion = true;

beforeEach(() => {
  sessionStorage.setItem('sina-cine-intro', 'seen');
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reducedMotion : query.includes('min-width: 1100px'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(async () => {
  cleanup();
  reducedMotion = true;
  await act(async () => {
    await i18n.changeLanguage('en');
  });
});

const renderLanding = () =>
  render(
    <MemoryRouter>
      <CinematicLanding />
    </MemoryRouter>,
  );

describe('CinematicLanding', () => {
  it('renders the official brand hero, promo button and sign-in panel', () => {
    renderLanding();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/FROM A SINGLE IDEA/i);
    expect(screen.getByRole('button', { name: /watch promo/i })).toBeInTheDocument();
    expect(screen.getAllByText('SINA AI STUDIO').length).toBeGreaterThan(0);
    // Continue stays disabled until the terms box is ticked.
    const cont = screen.getByRole('button', { name: /^continue$/i });
    expect(cont).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(cont).toBeEnabled();
  });

  it('renders all six worlds with their six steps each (static / reduced-motion mode)', () => {
    renderLanding();
    for (const title of ['GAME WORLD', 'WEB WORLD', 'VIDEO WORLD', 'AUDIO WORLD', 'CHARACTER WORLD', '3D WORLD']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(document.querySelectorAll('.ws-step')).toHaveLength(36);
    expect(screen.queryByTestId('cosmos')).not.toBeInTheDocument();
  });

  it('opens the promo without autoplaying sound', () => {
    renderLanding();
    fireEvent.click(screen.getByRole('button', { name: /watch promo/i }));
    const video = document.querySelector('video.cine-video') as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.muted).toBe(true);
    expect(video.getAttribute('preload')).toBe('none');
  });

  it('switches to Persian (RTL) with the reference copy', async () => {
    renderLanding();
    fireEvent.click(screen.getByRole('button', { name: /switch language/i }));
    expect(await screen.findByRole('heading', { name: 'جهان بازی' })).toBeInTheDocument();
    expect(screen.getByText('تبدیل تصویر به ویدئو')).toBeInTheDocument();
    expect(screen.getAllByText('دسترسی بنیان‌گذاران').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('از یک ایده');
    expect(screen.getByRole('button', { name: /بازی‌ات را بساز/ })).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('opens an honest "coming soon" game demo overlay from Build a game', () => {
    renderLanding();
    fireEvent.click(screen.getByRole('button', { name: /build a game/i }));
    const dialog = screen.getByRole('dialog', { name: /game builder demo/i });
    expect(dialog).toHaveTextContent(/coming soon/i);
    // A placeholder only: no canvas, no game loop.
    expect(dialog.querySelector('canvas')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /game builder demo/i })).not.toBeInTheDocument();
  });

  it('mounts the WebGL journey track when motion is allowed and WebGL exists', async () => {
    reducedMotion = false;
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => ({}) as unknown as RenderingContext);
    renderLanding();
    expect(await screen.findByTestId('cosmos')).toBeInTheDocument();
    expect(document.querySelector('.cine-track')).toBeTruthy();
    spy.mockRestore();
  });
});

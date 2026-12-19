// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import CinematicLanding from './CinematicLanding';
import apiClient from '../services/api';
import { OPEN_AUTH_EVENT } from '../components/auth/authModal';

let reducedMotion = true;
let narrowScreen = false;

beforeEach(() => {
  vi.spyOn(apiClient, 'getAuthProviders').mockResolvedValue({ success: true, timestamp: '', requestId: '', data: { email: true, google: null, phone: null } });
  sessionStorage.setItem('sina-cine-intro', 'seen');
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion')
      ? reducedMotion
      : query.includes('max-width: 899px')
        ? narrowScreen
        : query.includes('min-width: 1100px') && !narrowScreen,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  reducedMotion = true;
  narrowScreen = false;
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

  it('draws the universe from painted art: the core planet with the S emblem on it (no film negatives) and six illustrated planets, no WebGL', () => {
    renderLanding();
    const imgs = [...document.querySelectorAll('.uv-core img')].map((i) => i.getAttribute('src') ?? '');
    expect(imgs.some((s) => /\/brand\/hero\/core-planet(-sm)?\.webp$/.test(s))).toBe(true);
    expect(imgs.some((s) => /\/brand\/logo\/sina-mark-(256|512)\.webp$/.test(s))).toBe(true);
    // The blue gamepad S is reserved for the promo intro, never the hero.
    expect(imgs.some((s) => /s-emblem/.test(s))).toBe(false);
    expect(imgs.some((s) => /film/.test(s))).toBe(false);
    const planets = [...document.querySelectorAll('.uv-planet img')].map((i) => i.getAttribute('src'));
    expect(planets).toHaveLength(6);
    for (const p of planets) expect(p).toMatch(/\/brand\/universe\/planet-.+\.webp$/);
    // Only the lightweight 2D live-scene layers (game reel, city) draw on canvas — no WebGL scene.
    for (const c of document.querySelectorAll('canvas')) {
      expect(c.className).toMatch(/^(gr|cl|fx)-canvas$/);
      expect(c.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('renders all six worlds with their six in-scene steps each (static / reduced-motion mode)', () => {
    renderLanding();
    for (const title of ['GAME WORLD', 'WEB WORLD', 'VIDEO WORLD', 'AUDIO WORLD', 'CHARACTER WORLD', '3D WORLD']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(document.querySelectorAll('.uw-step')).toHaveLength(36);
    expect(screen.getByText('Image to video')).toBeInTheDocument();
    expect(screen.getByText('Mix & master')).toBeInTheDocument();
  });

  it('opens every world from its scene: no world is left as coming soon', () => {
    renderLanding();
    for (const name of [/enter the game world/i, /enter the web world/i, /enter the video world/i, /enter the audio world/i, /enter the character world/i, /enter the 3d world/i]) {
      const b = screen.getByRole('button', { name });
      expect(b).toBeEnabled();
      expect(b).not.toHaveTextContent(/coming soon/i);
    }
  });

  it('opens the promo without autoplaying sound', () => {
    renderLanding();
    fireEvent.click(screen.getByRole('button', { name: /watch promo/i }));
    const video = document.querySelector('video.cine-video') as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.muted).toBe(true);
    expect(video.getAttribute('preload')).toBe('none');
    const sources = [...video.querySelectorAll('source')].map((s) => s.getAttribute('type'));
    expect(sources).toEqual(['video/webm', 'video/mp4']);
  });

  it('switches to Persian (RTL) with native copy', async () => {
    renderLanding();
    fireEvent.click(screen.getAllByRole('button', { name: 'فارسی' })[0]);
    expect(await screen.findByRole('heading', { name: 'جهان بازی' })).toBeInTheDocument();
    expect(screen.getByText('تبدیل تصویر به ویدئو')).toBeInTheDocument();
    expect(screen.getAllByText('دسترسی بنیان‌گذاران').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('از یک ایده');
    expect(screen.getByRole('button', { name: /ورود به جهان بازی/ })).toBeEnabled();
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('mounts the scroll-camera track when motion is allowed on a large screen', () => {
    reducedMotion = false;
    renderLanding();
    expect(document.querySelector('.cine-track')).toBeTruthy();
    expect(document.querySelector('.uv-camera .uv-system')).toBeTruthy();
    // worlds wait hidden until the camera enters them
    expect(document.querySelectorAll('.uw-cinematic[data-visible="false"]')).toHaveLength(6);
  });

  it('flies to a world when its planet is pressed', () => {
    reducedMotion = false;
    renderLanding();
    const scroll = window.scrollTo as unknown as ReturnType<typeof vi.fn>;
    fireEvent.click(screen.getByRole('button', { name: /fly to video world/i }));
    expect(scroll).toHaveBeenCalled();
  });

  it('keeps phones on the light stacked layout even when motion is allowed', () => {
    reducedMotion = false;
    narrowScreen = true;
    renderLanding();
    expect(document.querySelector('.cine-track')).toBeNull();
    expect(document.querySelectorAll('.uw-static.is-tall')).toHaveLength(6);
  });

  it('labels the planets in Persian when the page is in RTL', async () => {
    renderLanding();
    fireEvent.click(screen.getAllByRole('button', { name: 'فارسی' })[0]);
    await screen.findByRole('heading', { name: 'جهان بازی' });
    const labels = [...document.querySelectorAll('.uv-planet-label')].map((l) => l.textContent);
    expect(labels).toEqual(['بازی', 'وب', 'ویدئو', 'صدا', 'شخصیت', 'سه\u200cبعدی']);
  });

  it('shows the official logo from the single brand source, with vector UI icons and no emoji glyphs', () => {
    renderLanding();
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const header = document.querySelector('header.cine-nav') as HTMLElement;
    const panel = document.querySelector('aside.cine-panel') as HTMLElement;
    expect(header.textContent).not.toMatch(emoji);
    expect(panel.textContent).not.toMatch(emoji);
    const logo = header.querySelector('img.sina-brand-mark') as HTMLImageElement;
    expect(logo).toBeTruthy();
    expect(logo.getAttribute('src')).toMatch(/^\/brand\/logo\/sina-mark-/);
    expect(within(header.querySelector('nav.cine-links') as HTMLElement).getByRole('button', { name: /^home$/i })).toHaveAttribute('aria-current', 'page');
  });

  it('marks Google as soon when the server has no Google client id', async () => {
    renderLanding();
    await act(async () => { await Promise.resolve(); });
    const google = screen.getByTestId('landing-google-soon');
    expect(google).toBeDisabled();
    expect(google).toHaveTextContent(/soon/i);
  });

  it('enables Google from /auth/providers and opens the shared sign-in modal', async () => {
    vi.spyOn(apiClient, 'getAuthProviders').mockResolvedValue({ success: true, timestamp: '', requestId: '', data: { email: true, google: { clientId: 'cid' }, phone: null } });
    const opened = vi.fn();
    window.addEventListener(OPEN_AUTH_EVENT, opened);
    renderLanding();
    const google = await screen.findByTestId('landing-google-live');
    expect(google).toBeEnabled();
    expect(google).not.toHaveTextContent(/soon/i);
    expect(screen.getByText(/Phone sign-in is coming soon/)).toBeInTheDocument();
    fireEvent.click(google);
    expect(opened).toHaveBeenCalledTimes(1);
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ mode: 'login', redirect: '/dashboard' });
    window.removeEventListener(OPEN_AUTH_EVENT, opened);
  });
  it('shows the game HUD with a star map that fast-travels (also on keys 1–6) in the cinematic flight', () => {
    reducedMotion = false;
    renderLanding();
    const map = screen.getByRole('navigation', { name: /star map/i });
    expect(within(map).getAllByRole('button')).toHaveLength(7);
    const scroll = window.scrollTo as unknown as ReturnType<typeof vi.fn>;
    fireEvent.click(within(map).getByRole('button', { name: /travel to audio world/i }));
    expect(scroll).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: '3' });
    expect(scroll).toHaveBeenCalledTimes(2);
    // typing in a field never triggers travel
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: '2' });
    expect(scroll).toHaveBeenCalledTimes(2);
    input.remove();
  });

  it('gives each world its own identity: sector code, grade and title motion', () => {
    renderLanding();
    const game = document.getElementById('world-game') as HTMLElement;
    const web = document.getElementById('world-web') as HTMLElement;
    expect(game.className).toMatch(/uw-motion-forge/);
    expect(web.className).toMatch(/uw-motion-glitch/);
    expect(game.querySelector('.uw-grade')).toBeTruthy();
    expect(game.querySelector('.uw-sector')).toHaveTextContent('S-01');
    // the animated title keeps its accessible name
    expect(screen.getByRole('heading', { name: 'GAME WORLD' }).querySelectorAll('.uw-ch').length).toBe(9);
  });

  it('plays the official logo film once per session with the founder credit, and skips on Enter', async () => {
    reducedMotion = false;
    sessionStorage.removeItem('sina-cine-intro');
    vi.useFakeTimers();
    renderLanding();
    const film = screen.getByRole('dialog', { name: /opening film/i });
    expect(film).toBeInTheDocument();
    const video = film.querySelector('video') as HTMLVideoElement;
    expect(video.muted).toBe(true);
    expect([...video.querySelectorAll('source')].map((s) => s.getAttribute('src')).join(' ')).toMatch(/\.mp4/);
    act(() => { vi.advanceTimersByTime(8000); });
    const credit = screen.getByTestId('intro-credit');
    expect(credit).toHaveClass('is-on');
    expect(credit).toHaveTextContent('FOUNDER');
    expect(credit).toHaveTextContent('M. Safarpur');
    expect(credit).toHaveTextContent('بنیان‌گذار: م. صفارپور');
    fireEvent.keyDown(window, { key: 'Enter' });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole('dialog', { name: /opening film/i })).toBeNull();
    expect(sessionStorage.getItem('sina-cine-intro')).toBe('seen');
    vi.useRealTimers();
  });

  it('never holds the page: the film leaves on its own after a safety timeout', () => {
    reducedMotion = false;
    sessionStorage.removeItem('sina-cine-intro');
    vi.useFakeTimers();
    renderLanding();
    expect(screen.getByRole('dialog', { name: /opening film/i })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(16000); });
    expect(screen.queryByRole('dialog', { name: /opening film/i })).toBeNull();
    vi.useRealTimers();
  });

  it('skips the opening film for reduced motion', () => {
    reducedMotion = true;
    sessionStorage.removeItem('sina-cine-intro');
    renderLanding();
    expect(screen.queryByRole('dialog', { name: /opening film/i })).toBeNull();
  });

  it('has no Website/Game shortcut boxes on the first screen and no top-bar Login', () => {
    renderLanding();
    const nav = document.querySelector('.cine-nav') as HTMLElement;
    expect(nav.textContent ?? '').not.toMatch(/log ?in|sign ?in/i);
    const hero = document.querySelector('.cine-hero') as HTMLElement;
    expect(hero.querySelector('.cine-quick, .cine-build-cards')).toBeNull();
  });

  it('has a site footer with contact, product, partners, investment, privacy and terms', () => {
    renderLanding();
    const footer = document.querySelector('footer') as HTMLElement;
    expect(footer).toBeTruthy();
    const text = footer.textContent ?? '';
    for (const w of [/contact/i, /privacy/i, /terms/i, /partner/i, /invest/i]) expect(text).toMatch(w);
  });
});

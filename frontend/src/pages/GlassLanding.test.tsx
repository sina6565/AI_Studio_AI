// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import GlassLanding from './GlassLanding';
import apiClient from '../services/api';
import { OPEN_AUTH_EVENT } from '../components/auth/authModal';

let reducedMotion = true;
let narrowScreen = false;

beforeEach(() => {
  vi.spyOn(apiClient, 'getAuthProviders').mockResolvedValue({ success: true, timestamp: '', requestId: '', data: { email: true, google: null, phone: null } });
  sessionStorage.setItem('sina-cine-intro', 'seen');
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reducedMotion : query.includes('max-width: 1099px') ? narrowScreen : false,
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

const renderLanding = () => render(<MemoryRouter><GlassLanding /></MemoryRouter>);

describe('GlassLanding (homepage v3)', () => {
  it('renders the prompt-first hero: headline, prompt box with the six worlds, promo, journey link and true proof', () => {
    renderLanding();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/from a single idea/i);
    const prompt = screen.getByTestId('hero-prompt');
    expect(within(prompt).getByRole('textbox', { name: /describe what you want to create/i })).toBeInTheDocument();
    expect(within(prompt).getAllByRole('radio')).toHaveLength(6);
    expect(within(prompt).getByRole('button', { name: /start creating/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /watch promo/i })).toBeInTheDocument();
    for (const a of screen.getAllByRole('link', { name: /fly through the universe/i })) expect(a).toHaveAttribute('href', '/journey');
    expect(screen.getByRole('list', { name: /sina in numbers/i })).toHaveTextContent('13 game genres live');
    // No sign-in panel competes with the prompt in the hero (benchmark: one action on the first screen).
    expect(screen.queryByRole('complementary', { name: /login/i })).toBeNull();
    // jsdom has no WebGL: the 2D poster is the hero art.
    expect(screen.getByTestId('flagship-hero')).toHaveAttribute('data-mode', '2d');
  });

  it('sends the prompt to the chosen world: signed-out visitors get sign-up with the idea kept', () => {
    renderLanding();
    const seen: unknown[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener(OPEN_AUTH_EVENT, on);
    const prompt = screen.getByTestId('hero-prompt');
    fireEvent.click(within(prompt).getByRole('radio', { name: /audio/i }));
    fireEvent.change(within(prompt).getByRole('textbox'), { target: { value: 'calm piano at night' } });
    fireEvent.click(within(prompt).getByRole('button', { name: /start creating/i }));
    expect(seen).toEqual([{ mode: 'signup', redirect: '/studio/audio?prompt=calm%20piano%20at%20night' }]);
    window.removeEventListener(OPEN_AUTH_EVENT, on);
  });

  it('puts the golden core planet at the centre of the hero with the S emblem on it, and no film negatives', () => {
    renderLanding();
    const planet = document.querySelector('.gl-orbit .gl-core-planet img');
    expect(planet?.getAttribute('src')).toBe('/brand/hero/core-planet.webp');
    const emblem = document.querySelector('.gl-orbit .gl-emblem img');
    expect(emblem?.getAttribute('src')).toBe('/brand/logo/sina-mark-512.webp');
    // The core sits under the emblem in stacking order (S on the planet).
    const order = [...document.querySelectorAll('.gl-orbit > *')].map((n) => n.getAttribute('class') ?? '');
    expect(order.findIndex((c) => c.split(' ').includes('gl-core'))).toBeLessThan(order.findIndex((c) => c.split(' ').includes('gl-emblem')));
    const srcs = [...document.querySelectorAll('.gl-hero img')].map((i) => `${i.getAttribute('src')} ${i.getAttribute('srcset') ?? ''}`);
    for (const s of srcs) expect(s).not.toMatch(/film|chrome-s/);
  });

  it('keeps the six worlds: orbiting planets in the hero and one glass card each', () => {
    renderLanding();
    expect(document.querySelectorAll('.gl-planet')).toHaveLength(6);
    for (const p of document.querySelectorAll('.gl-planet img')) expect(p.getAttribute('src')).toMatch(/\/brand\/universe\/planet-.+-sm\.webp$/);
    for (const title of ['GAME WORLD', 'WEB WORLD', 'VIDEO WORLD', 'AUDIO WORLD', 'CHARACTER WORLD', '3D WORLD']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    // Each world is a living glass stage with its features as orbiting chips (no numbered list).
    expect(document.querySelectorAll('.ws-panel')).toHaveLength(6);
    expect(document.querySelectorAll('.ws-panel .fo-chip')).toHaveLength(36);
    expect(document.querySelectorAll('.ws-panel ol')).toHaveLength(0);
    expect(screen.getAllByTestId(/^genre-tile-/)).toHaveLength(12);
    expect(screen.getByTestId('video-film-slot')).toBeInTheDocument();
  });

  it('has every section: worlds, how it works with SINA, live demo, pricing, showcase, founder access, footer', () => {
    renderLanding();
    for (const id of ['worlds', 'how', 'demo', 'pricing', 'showcase', 'founder', 'about']) expect(document.getElementById(id)).toBeTruthy();
    expect(document.querySelector('#how svg.sina-orb')).toBeTruthy();
    expect(document.querySelectorAll('.gl-how-step')).toHaveLength(4);
    expect(document.querySelector('#demo .gl-site')).toBeTruthy();
    expect(document.querySelector('#demo canvas.gr-canvas')).toBeTruthy();
    expect(document.querySelectorAll('.gl-price')).toHaveLength(3);
    expect(screen.getByTestId('site-footer')).toBeInTheDocument();
  });

  it('needs the Privacy / Terms agreement before Continue opens sign-in (phone sheet)', () => {
    narrowScreen = true;
    renderLanding();
    const seen: unknown[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent).detail);
    window.addEventListener(OPEN_AUTH_EVENT, on);
    fireEvent.click(screen.getByRole('button', { name: /enter the studio/i }));
    const panel = screen.getByRole('complementary', { name: /login/i });
    const cont = within(panel).getByRole('button', { name: /^continue$/i });
    fireEvent.click(cont);
    expect(seen).toHaveLength(0);
    fireEvent.click(within(panel).getByRole('checkbox'));
    fireEvent.click(cont);
    expect(seen).toEqual([{ mode: 'login', redirect: '/dashboard' }]);
    // Continue hands over to the sign-in modal and closes the sheet.
    expect(screen.queryByRole('complementary', { name: /login/i })).toBeNull();
    window.removeEventListener(OPEN_AUTH_EVENT, on);
  });

  it('links Plus and Earn credits from the pricing plates; the only prices are the real Plus plans (teaser)', () => {
    renderLanding();
    const pricing = document.getElementById('pricing') as HTMLElement;
    expect(within(pricing).getByRole('button', { name: /get sina plus/i })).toBeInTheDocument();
    expect(within(pricing).getByRole('button', { name: /watch ads & earn/i })).toBeInTheDocument();
    const teaser = within(pricing).getByTestId('pricing-teaser');
    expect(teaser).toHaveTextContent('$10');
    expect(within(teaser).getByRole('link', { name: /see all plans/i })).toHaveAttribute('href', '/plus');
    const plates = Array.from(pricing.querySelectorAll('.gl-price')).map((el) => el.textContent).join(' ');
    expect(plates).not.toMatch(/[$€£]|\btoman\b|تومان/i);
    expect(screen.getAllByTestId('nav-pricing')[0]).toHaveAttribute('href', '/plus');
  });

  it('opens the sign-in sheet on phones from the founder call to action', () => {
    narrowScreen = true;
    renderLanding();
    expect(screen.queryByRole('complementary', { name: /login/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /enter the studio/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: /login/i })).toBeInTheDocument();
  });

  it('switches to Persian (RTL) with native copy', async () => {
    renderLanding();
    fireEvent.click(screen.getAllByRole('button', { name: 'فارسی' })[0]);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('از یک ایده');
    expect(screen.getByRole('heading', { name: 'جهان بازی' })).toBeInTheDocument();
    expect(screen.getByText('شروع آفرینش')).toBeInTheDocument();
    expect(document.querySelector('.gl')).toHaveClass('is-fa');
  });
});

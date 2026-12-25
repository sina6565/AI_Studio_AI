// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n/config';
import enHome from '../i18n/locales/home.en.json';
import faHome from '../i18n/locales/home.fa.json';

vi.mock('../launch/campaign', async () => {
  const actual = await vi.importActual<typeof import('../launch/campaign')>('../launch/campaign');
  return { ...actual, CAMPAIGN_MODE: true };
});
vi.mock('../services/api', () => ({ default: { getToken: () => null, joinWaitlist: vi.fn() } }));

import StudioHome from './StudioHome';
import { OPEN_GUEST_GATE_EVENT } from '../explore/guest';

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

const renderHome = () => render(<MemoryRouter><StudioHome /></MemoryRouter>);

beforeEach(() => localStorage.clear());
afterEach(async () => { cleanup(); await i18n.changeLanguage('en'); });

describe('studio home (calm, product-first)', () => {
  it('has the same copy keys in English and Persian', () => {
    expect(keys(faHome).sort()).toEqual(keys(enHome).sort());
    expect((faHome.studioHome.faq.items as unknown[]).length).toBe((enHome.studioHome.faq.items as unknown[]).length);
  });

  it('renders one promise, a prompt box, one CTA and the product sections in order', async () => {
    await i18n.changeLanguage('en');
    const { container } = renderHome();
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('Describe it.');
    expect(h1).toHaveTextContent('SINA builds the website, game, video, music or 3D.');
    expect(screen.getByLabelText(enHome.studioHome.hero.promptLabel)).toBeInTheDocument();
    expect(screen.getByTestId('hero-cta')).toHaveTextContent(enHome.studioHome.hero.send);
    expect(screen.getByText(enHome.studioHome.hero.free)).toBeInTheDocument();
    const order = Array.from(container.querySelectorAll('section[id]')).map((s) => s.id);
    expect(order).toEqual(['top', 'work', 'worlds', 'models', 'how', 'uses', 'pricing', 'faq', 'early-access']);
    // No launch promo, countdown or daily drops on the home any more.
    expect(container.querySelector('#launch')).toBeNull();
    expect(screen.queryByTestId('daily-drops')).toBeNull();
    expect(screen.getAllByRole('link', { name: /Explore the SINA universe/ })[0]).toHaveAttribute('href', '/universe');
  });

  it('shows six real outputs with status chips and six worlds', () => {
    renderHome();
    for (const id of ['rally', 'saffron', 'parvaz', 'chase', 'arena', 'voice']) expect(screen.getByTestId(`work-${id}`)).toBeInTheDocument();
    expect(within(screen.getByTestId('work-rally')).getByText('Play-tested')).toBeInTheDocument();
    for (const id of ['game', 'web', 'video', 'audio', 'character', 'threeD']) expect(screen.getByTestId(`world-${id}`)).toHaveAttribute('href', `/world/${id}`);
  });

  it('promo v2 hero: the six worlds orbit the S, the mascot greets, the film is one tap away', () => {
    renderHome();
    expect(screen.getByTestId('home-orbit')).toBeInTheDocument();
    for (const id of ['game', 'web', 'video', 'audio', 'character', 'threeD']) expect(screen.getByTestId(`orbit-planet-${id}`)).toBeInTheDocument();
    expect(screen.getByText(enHome.demoV2.mascot)).toBeInTheDocument();
    expect(screen.getByTestId('hero-film')).toHaveTextContent(enHome.studioHome.hero.film);
  });

  it('campaign: the CTA opens the early-access (email) dialog and the prompt never leaves the page', () => {
    renderHome();
    const opened = vi.fn();
    window.addEventListener(OPEN_GUEST_GATE_EVENT, opened);
    fireEvent.change(screen.getByLabelText(enHome.studioHome.hero.promptLabel), { target: { value: 'A neon racing game' } });
    fireEvent.click(screen.getByTestId('hero-chip-game'));
    expect(screen.getByTestId('hero-chip-game')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByTestId('hero-cta'));
    expect(opened).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('nav-cta'));
    expect(opened).toHaveBeenCalledTimes(2);
    window.removeEventListener(OPEN_GUEST_GATE_EVENT, opened);
  });

  it('pricing teaser: English defaults to International ($10, was $20); switching to Iran shows toman', () => {
    renderHome();
    expect(screen.getByTestId('region-international')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('teaser-price')).toHaveTextContent('from $10 / month');
    expect(screen.getByTestId('teaser-was')).toHaveTextContent('$20');
    fireEvent.click(screen.getByTestId('region-iran'));
    expect(screen.getByTestId('teaser-price')).toHaveTextContent('750,000 Toman');
    expect(localStorage.getItem('sina-pricing-region')).toBe('iran');
  });

  it('Persian: right-to-left copy, Iran (toman) by default, switchable to International', async () => {
    await i18n.changeLanguage('fa');
    const { container } = renderHome();
    expect(container.querySelector('.sx')).toHaveClass('is-fa');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(faHome.studioHome.hero.title1);
    expect(screen.getByTestId('hero-cta')).toHaveTextContent(faHome.studioHome.hero.send);
    expect(screen.getByTestId('region-iran')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('teaser-price')).toHaveTextContent('۷۵۰٬۰۰۰ تومان');
    fireEvent.click(screen.getByTestId('region-international'));
    expect(screen.getByTestId('teaser-price')).toHaveTextContent('۱۰');
    expect(screen.getByTestId('teaser-price')).toHaveTextContent('$');
  });
});

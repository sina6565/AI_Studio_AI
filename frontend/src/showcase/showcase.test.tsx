// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/config';
import en from '../i18n/locales/showcase.en.json';
import fa from '../i18n/locales/showcase.fa.json';
import { OPEN_GUEST_GATE_EVENT } from '../explore/guest';
import { DROP_DAYS, nextDayFor, publishedDays } from './campaignDays';
import { WORLD_SHOWCASE } from './worldShowcase';
import WorldShowcase from './WorldShowcase';
import DailyDrops from './DailyDrops';
import PartnersCta from './PartnersCta';

afterEach(() => cleanup());
const PUBLIC = join(__dirname, '..', '..', 'public');
const persian = /[\u0600-\u06FF]/;

type Tree = string | { [k: string]: Tree };
const leaves = (o: Tree, pre = ''): string[] => (typeof o === 'string' ? [pre] : Object.entries(o).flatMap(([k, v]) => leaves(v, pre ? `${pre}.${k}` : k)));

describe('campaign-days.json (daily drops content)', () => {
  it('has 14 days, each with 2 films, posts, images and a partner angle in EN + FA', () => {
    expect(DROP_DAYS.map((d) => d.day)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    for (const d of DROP_DAYS) {
      expect(d.films, `day ${d.day}`).toHaveLength(2);
      expect(d.posts.length).toBeGreaterThanOrEqual(2);
      expect(d.images.length).toBeGreaterThanOrEqual(1);
      for (const bi of [d.title, d.partner, ...d.posts, ...d.films.map((f) => f.title), ...d.images.map((i) => i.alt)]) {
        expect(bi.en.trim()).not.toBe('');
        expect(persian.test(bi.fa), bi.fa).toBe(true);
        expect(persian.test(bi.en), bi.en).toBe(false);
      }
    }
  });

  it('only points at files that exist under public/', () => {
    const paths = DROP_DAYS.flatMap((d) => [...d.films.flatMap((f) => [f.poster, f.src]), ...d.images.map((i) => i.src)]).filter(Boolean) as string[];
    for (const p of paths) expect(existsSync(join(PUBLIC, p)), p).toBe(true);
    const shown = Object.values(WORLD_SHOWCASE).flatMap((w) => w.items.flatMap((i) => [i.src, i.poster])).filter(Boolean) as string[];
    for (const p of shown) expect(existsSync(join(PUBLIC, p)), p).toBe(true);
  });

  it('publishes days up to today, newest first, and finds the next day for a world', () => {
    expect(publishedDays(3).map((d) => d.day)).toEqual([3, 2, 1]);
    expect(publishedDays(3, 'game').map((d) => d.day)).toEqual([3]);
    expect(publishedDays(1, 'web')).toEqual([]);
    expect(nextDayFor(1, 'web')?.day).toBe(8);
  });

  it('every world has 3–4 suggested prompts in both languages', () => {
    for (const w of Object.values(WORLD_SHOWCASE)) {
      expect(w.prompts.length).toBeGreaterThanOrEqual(3);
      expect(w.prompts.length).toBeLessThanOrEqual(4);
      for (const p of w.prompts) expect(persian.test(p.fa)).toBe(true);
    }
  });

  it('showcase dictionaries have the same keys', () => {
    expect(leaves(fa as Tree).sort()).toEqual(leaves(en as Tree).sort());
  });
});

describe('world showcase', () => {
  it('shows real outputs; the prompt box only opens early access, sends nothing, echoes nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const gate = vi.fn();
    window.addEventListener(OPEN_GUEST_GATE_EVENT, gate);
    render(<MemoryRouter><WorldShowcase world="game" /></MemoryRouter>);
    expect(screen.getByTestId('world-showcase-game')).toBeInTheDocument();
    expect(document.querySelector('img[src$="/stage/game/pro-rally.webp"]')).not.toBeNull();
    const evil = '<img src=x onerror=alert(1)>';
    const input = screen.getByPlaceholderText('Describe what you want to create…');
    fireEvent.change(input, { target: { value: evil } });
    fireEvent.click(screen.getByTestId('showcase-send'));
    expect(gate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Desert rally against the clock with drifting'));
    expect(gate).toHaveBeenCalledTimes(2);
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(document.body.textContent).not.toContain('onerror');
    expect(fetchSpy).not.toHaveBeenCalled();
    window.removeEventListener(OPEN_GUEST_GATE_EVENT, gate);
    fetchSpy.mockRestore();
  });
});

describe('daily drops + partners', () => {
  it('on day 1 shows the two day-1 films and the Partners & Investors CTA', () => {
    render(<MemoryRouter><DailyDrops now={new Date('2026-12-21T12:00:00+03:30')} /></MemoryRouter>);
    expect(screen.getByTestId('drop-day-1')).toBeInTheDocument();
    expect(screen.queryByTestId('drop-day-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('drop-film-d1-promo').querySelector('video')).not.toBeNull();
    expect(screen.getByTestId('cta-partners')).toHaveAttribute('href', '/partners');
    expect(screen.getByTestId('cta-investors')).toHaveAttribute('href', '/investors');
  });

  it('inside a world before its day: a "drops on day N" teaser', () => {
    render(<MemoryRouter><DailyDrops world="web" now={new Date('2026-12-21T12:00:00+03:30')} /></MemoryRouter>);
    expect(screen.getByTestId('drop-next-8')).toHaveTextContent('Drops on day 8');
  });

  it('compact CTA for the footer', () => {
    render(<MemoryRouter><PartnersCta compact /></MemoryRouter>);
    expect(screen.getByTestId('partners-cta-compact')).toHaveTextContent('Partners & Investors');
  });
});

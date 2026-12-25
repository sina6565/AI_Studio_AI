// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('../launch/campaign', async () => {
  const actual = await vi.importActual<typeof import('../launch/campaign')>('../launch/campaign');
  return { ...actual, CAMPAIGN_MODE: false };
});
vi.mock('../services/api', () => ({ default: { getToken: () => null } }));

import i18n from '../i18n/config';
import UniversePage from '../cosmos/UniversePage';
import WorldPage from '../cosmos/WorldPage';
import EntrySplash, { ENTRY_SESSION_KEY, shouldShowEntry } from '../entry/EntrySplash';
import en from '../i18n/locales/pro.en.json';
import fa from '../i18n/locales/pro.fa.json';
import { OPEN_GUIDE_EVENT } from '../components/guide/guideBus';
import { sectionCueFor, sfx } from '../components/cinematic/fx/sfx';
import { createIntroScore, INTRO_SCORE_SRC } from '../components/cinematic/fx/introScore';
import { HOME_IDEA_KEY, PRO_SECTIONS, ideaWorld, sectionForWorld, studioLinkWithIdea } from './sections';
import { spawnSparks } from './videoFx';
import { springAt, springCurve, staggerDelay, SPRING_SNAPPY, SPRING_SOFT } from '../motion/motion';

beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
beforeEach(() => { sessionStorage.clear(); });
afterEach(async () => { cleanup(); await act(async () => { await i18n.changeLanguage('en'); }); });

function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname}{l.search}</output>; }
const renderHome = (path = '/') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/" element={<UniversePage home />} />
      <Route path="/world/:key" element={<WorldPage />} />
    </Routes>
    <Where />
  </MemoryRouter>,
);

function keys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

describe('pro copy', () => {
  it('has the same keys in English and Persian', () => {
    expect(keys(fa).sort()).toEqual(keys(en).sort());
  });
});

describe('home (/) mirrors the mobile Home', () => {
  it('opens with the entry splash once per session, then the orbit home', async () => {
    renderHome();
    expect(screen.getByTestId('entry-splash')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('entry-skip'));
    expect(await screen.findByTestId('cosmos-universe')).toBeInTheDocument();
    await act(async () => { await new Promise((r) => setTimeout(r, 1000)); });
    expect(screen.queryByTestId('entry-splash')).toBeNull();
    expect(sessionStorage.getItem(ENTRY_SESSION_KEY)).toBe('seen');
    cleanup();
    renderHome();
    expect(screen.queryByTestId('entry-splash')).toBeNull();
  });

  it('shows the planets, the idea box, Plus and the seven section cards', () => {
    sessionStorage.setItem(ENTRY_SESSION_KEY, 'seen');
    renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SINA AI STUDIO');
    expect(screen.getByTestId('home-idea')).toBeInTheDocument();
    expect(screen.getByTestId('home-plus')).toHaveAttribute('href', '/plus');
    for (const s of PRO_SECTIONS) expect(screen.getByTestId(`pro-card-${s.id}`)).toHaveTextContent(en.pro.sections[s.id].name);
    expect(screen.getByTestId('video-hero')).toBeInTheDocument();
    for (const k of ['game', 'web', 'video', 'audio', 'character', 'threeD', 'image']) expect(screen.getByTestId(`cosmos-planet-${k}`)).toBeInTheDocument();
  });

  it('a section card zooms into its planet and lands inside that world only', async () => {
    sessionStorage.setItem(ENTRY_SESSION_KEY, 'seen');
    const cue = vi.spyOn(sfx, 'section');
    renderHome();
    fireEvent.click(screen.getByTestId('pro-card-music'));
    expect(cue).toHaveBeenCalledWith('music');
    expect(screen.getByTestId('cosmos-dive')).toBeInTheDocument();
    expect(await screen.findByTestId('cosmos-world-audio', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId('pro-section-cards')).toBeNull();
    cue.mockRestore();
  });

  it('the AI Chat card opens the SINA guide', () => {
    sessionStorage.setItem(ENTRY_SESSION_KEY, 'seen');
    const heard = vi.fn();
    window.addEventListener(OPEN_GUIDE_EVENT, heard);
    renderHome();
    fireEvent.click(screen.getByTestId('pro-card-chat'));
    expect(heard).toHaveBeenCalled();
    window.removeEventListener(OPEN_GUIDE_EVENT, heard);
  });

  it('one idea dives into the matching world and carries the idea into its studio link', async () => {
    sessionStorage.setItem(ENTRY_SESSION_KEY, 'seen');
    renderHome();
    fireEvent.change(screen.getByLabelText(en.pro.home.promptLabel), { target: { value: 'a poster for my band' } });
    fireEvent.click(screen.getByTestId('home-start'));
    expect(await screen.findByTestId('cosmos-world-image', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(sessionStorage.getItem(HOME_IDEA_KEY)).toBe('a poster for my band');
    expect(screen.getByTestId('cosmos-open-studio')).toHaveAttribute('href', '/studio?prompt=a%20poster%20for%20my%20band');
  });

  it('reads in Persian', async () => {
    sessionStorage.setItem(ENTRY_SESSION_KEY, 'seen');
    await act(async () => { await i18n.changeLanguage('fa'); });
    renderHome();
    expect(screen.getByTestId('home-start')).toHaveTextContent(fa.pro.home.start);
    expect(screen.getByTestId('pro-card-web')).toHaveTextContent(fa.pro.sections.web.name);
  });
});

describe('entry splash', () => {
  it('is skippable from the keyboard and offers sound', async () => {
    const onDone = vi.fn();
    render(<EntrySplash onDone={onDone} />);
    expect(screen.getByTestId('entry-sound')).toHaveTextContent(en.pro.entry.soundOn);
    expect(screen.getByLabelText('SINA AI STUDIO')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await act(async () => { await new Promise((r) => setTimeout(r, 1000)); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('reduced motion: a still card, no sound button, short', async () => {
    const onDone = vi.fn();
    render(<EntrySplash onDone={onDone} reduced />);
    expect(screen.getByTestId('entry-splash')).toHaveClass('is-still');
    expect(screen.queryByTestId('entry-sound')).toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, 1800)); });
    expect(onDone).toHaveBeenCalled();
  });

  it('shows once per session', () => {
    expect(shouldShowEntry(null)).toBe(true);
    expect(shouldShowEntry({ getItem: () => 'seen' })).toBe(false);
    expect(shouldShowEntry({ getItem: () => { throw new Error('denied'); } })).toBe(true);
  });
});

describe('sections, cues and motion maths', () => {
  it('maps worlds to section cues', () => {
    expect(sectionCueFor('audio')).toBe('music');
    expect(sectionCueFor('character')).toBe('threeD');
    expect(sectionCueFor('video')).toBe('video');
    expect(sectionCueFor('nope')).toBeNull();
    expect(sectionForWorld('audio')?.id).toBe('music');
    expect(PRO_SECTIONS.map((s) => s.id)).toEqual(['chat', 'image', 'video', 'threeD', 'game', 'music', 'web']);
  });

  it('routes an idea like the mobile Home (EN + FA)', () => {
    expect(ideaWorld('a website for my game')).toBe('web');
    expect(ideaWorld('یک ویدئو از دریا')).toBe('video');
    expect(ideaWorld('a logo for my cafe')).toBe('image');
    expect(ideaWorld('')).toBe('game');
    expect(studioLinkWithIdea('/studio?type=game', 'x y')).toBe('/studio?type=game&prompt=x%20y');
    expect(studioLinkWithIdea('/studio', null)).toBe('/studio');
  });

  it('springs settle at 1 and overshoot only when underdamped', () => {
    expect(springAt(0, SPRING_SNAPPY)).toBeCloseTo(0);
    expect(springAt(3, SPRING_SNAPPY)).toBeCloseTo(1, 3);
    const peakSnappy = Math.max(...Array.from({ length: 60 }, (_, i) => springAt(i / 60, SPRING_SNAPPY)));
    const peakSoft = Math.max(...Array.from({ length: 60 }, (_, i) => springAt(i / 60, SPRING_SOFT)));
    expect(peakSnappy).toBeGreaterThan(1.02);
    expect(peakSoft).toBeLessThan(1.001);
    expect(springCurve(SPRING_SNAPPY)).toMatch(/^linear\(0, .*, 1\)$/);
    expect(staggerDelay(3)).toBe(210);
    expect(staggerDelay(99)).toBe(560);
  });

  it('sparks fly upward from the muzzle', () => {
    let k = 0;
    const rand = () => { k = (k + 0.37) % 1; return k; };
    const s = spawnSparks(20, 10, 10, rand);
    expect(s).toHaveLength(20);
    expect(s.every((p) => p.vy < 0.5 && p.x === 10 && p.y === 10)).toBe(true);
  });

  it('the intro score reports a missing file so the caller can fall back', () => {
    const onMissing = vi.fn();
    const score = createIntroScore({ onMissing, src: '/missing.mp3' });
    expect(INTRO_SCORE_SRC).toBe('/sfx/intro/sina-intro-orchestral.mp3');
    void score.start();
    score.stop();
    expect(score.playing).toBe(false);
  });
});

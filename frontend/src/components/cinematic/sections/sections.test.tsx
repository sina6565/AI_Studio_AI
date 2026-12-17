// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../i18n/config';
import en from '../../../i18n/locales/en.json';
import fa from '../../../i18n/locales/fa.json';
import { TONES } from '../fx/sfx';
import { WORLDS } from '../worlds';
import CineLoader from './CineLoader';
import CinematicSection from './CinematicSection';
import SectionGate from './SectionGate';
import { APP_SECTION_KEYS, sectionForPath, sectionIdentity, type SectionKey } from './sections';

afterEach(cleanup);

describe('section identity', () => {
  const all: SectionKey[] = [...APP_SECTION_KEYS, ...WORLDS.map((w) => w.key)];

  it('gives every section and world a unique sector code, colour and a sound cue', () => {
    const ids = all.map(sectionIdentity);
    expect(new Set(ids.map((s) => s.code)).size).toBe(all.length);
    for (const s of ids) {
      expect(s.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(s.palette.length).toBeGreaterThanOrEqual(2);
      expect(TONES[s.cue]).toBeTruthy();
    }
    expect(sectionIdentity('web').code).toBe('S-02');
    expect(sectionIdentity('jobs').label).toBe('MISSION CONTROL');
  });

  it('has an English and a Persian title for every app section', () => {
    for (const k of APP_SECTION_KEYS) {
      expect(en.cineUi.sections[k]).toBeTruthy();
      expect(fa.cineUi.sections[k]).toBeTruthy();
    }
  });

  it('maps routes to sections, studio types included', () => {
    expect(sectionForPath('/dashboard')).toBe('dashboard');
    expect(sectionForPath('/studio')).toBe('studio');
    expect(sectionForPath('/studio', '?type=game')).toBe('game');
    expect(sectionForPath('/studio/video')).toBe('video');
    expect(sectionForPath('/studio/asset3d')).toBe('threeD');
    expect(sectionForPath('/studio/3d')).toBe('game');
    expect(sectionForPath('/play/abc')).toBe('game');
    expect(sectionForPath('/website-builder')).toBe('web');
    expect(sectionForPath('/projects')).toBe('projects');
    expect(sectionForPath('/jobs')).toBe('jobs');
    expect(sectionForPath('/pricing')).toBe('plus');
    expect(sectionForPath('/earn-credits')).toBe('earn');
    expect(sectionForPath('/login')).toBe('auth');
  });
});

describe('cinematic loader', () => {
  it('announces a readable status, not a bare spinner', async () => {
    await i18n.changeLanguage('en');
    render(<CineLoader section="jobs" />);
    const el = screen.getByTestId('cine-loader');
    expect(el).toHaveAttribute('role', 'status');
    expect(el).toHaveTextContent('Loading sector…');
    expect(el).toHaveTextContent('S-09 · MISSION CONTROL');
  });

  it('lights energy segments for known progress', () => {
    const { container } = render(<CineLoader section="game" progress={50} label="Half" />);
    expect(container.querySelectorAll('.cl-bar i.is-on').length).toBe(7);
  });

  it('speaks Persian', async () => {
    await i18n.changeLanguage('fa');
    render(<CineLoader variant="inline" />);
    expect(screen.getByTestId('cine-loader')).toHaveTextContent('در حال بارگذاری بخش…');
    await i18n.changeLanguage('en');
  });
});

describe('section gate', () => {
  it('plays the entry veil on a section change without unmounting the page', () => {
    const { rerender } = render(<SectionGate section="dashboard"><input data-testid="keep" defaultValue="" /></SectionGate>);
    const input = screen.getByTestId('keep') as HTMLInputElement;
    input.value = 'typed';
    rerender(<SectionGate section="jobs"><input data-testid="keep" defaultValue="" /></SectionGate>);
    const veil = screen.getByTestId('section-gate');
    expect(veil).toHaveAttribute('aria-hidden', 'true');
    expect(veil).toHaveTextContent('Mission Control');
    expect((screen.getByTestId('keep') as HTMLInputElement).value).toBe('typed');
  });

  it('removes the veil after the transition', async () => {
    render(<SectionGate section="plus"><p>vault</p></SectionGate>);
    await act(async () => { await new Promise((r) => setTimeout(r, 1150)); });
    expect(screen.queryByTestId('section-gate')).not.toBeInTheDocument();
    expect(screen.getByText('vault')).toBeInTheDocument();
  });
});

describe('cinematic section', () => {
  it('renders the level-card hero with the sector readout and the page body', () => {
    render(
      <MemoryRouter>
        <CinematicSection section="projects" title="My Projects" lead="Archive lead"><p>body</p></CinematicSection>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'My Projects' })).toBeInTheDocument();
    expect(screen.getByTestId('section-hero-projects')).toHaveTextContent('S-08 · ARCHIVE');
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('uses the painted scene for a world', () => {
    const { container } = render(<CinematicSection section="web" title="Web"><p /></CinematicSection>);
    expect(container.querySelector('.sh-art img')?.getAttribute('src')).toBe(WORLDS[1].scene);
  });
});

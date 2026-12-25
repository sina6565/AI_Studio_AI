// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from '../../i18n/config';
import enHome from '../../i18n/locales/home.en.json';
import faHome from '../../i18n/locales/home.fa.json';
import { GAME_STAGES, HOME_ORBIT_LAP_SECONDS, recClock, stageAt, stripFor } from './demoV2';
import { ORBIT_LAP_SECONDS, orbitPoint } from '../glass/orbit';
import { StudioStrip } from './DemoStrip';
import OrbitHero from './OrbitHero';
import { WORLDS } from '../cinematic/worlds';

afterEach(async () => { cleanup(); await i18n.changeLanguage('en'); });

describe('promo v2 language', () => {
  it('games show WIREFRAME → BLOCKOUT → TEXTURED → PLAYABLE; websites a checklist; video a REC frame', () => {
    expect(GAME_STAGES).toEqual(['wireframe', 'blockout', 'textured', 'playable']);
    expect(stripFor('game')?.kind).toBe('stages');
    expect(stripFor('web')?.kind).toBe('checklist');
    expect(stripFor('video')?.kind).toBe('rec');
    expect(stripFor('dashboard')).toBeUndefined();
  });

  it('every stage, checklist item and prompt has English and Persian copy', () => {
    for (const s of ['game', 'web', 'video', 'audio', 'character', 'threeD']) {
      const strip = stripFor(s)!;
      const group = strip.kind === 'checklist' ? 'checklist' : 'stages';
      for (const step of strip.steps) {
        expect((enHome.demoV2 as unknown as Record<string, Record<string, string>>)[group][step]).toBeTruthy();
        expect((faHome.demoV2 as unknown as Record<string, Record<string, string>>)[group][step]).toBeTruthy();
      }
      expect((enHome.demoV2.prompts as Record<string, string>)[s]).toBeTruthy();
      expect((faHome.demoV2.prompts as Record<string, string>)[s]).toBeTruthy();
    }
  });

  it('walks the stages slowly, holds the last one, then starts again', () => {
    expect(stageAt(0, 4)).toBe(0);
    expect(stageAt(2600 * 3, 4)).toBe(3);
    expect(stageAt(2600 * 5, 4)).toBe(3);
    expect(stageAt(2600 * 6, 4)).toBe(0);
  });

  it('formats the REC clock as mm:ss:ff', () => {
    expect(recClock(0)).toBe('00:00:00');
    expect(recClock(61_500)).toBe('01:01:12');
  });

  it('home orbit turns calmer than the old glass ring', () => {
    expect(HOME_ORBIT_LAP_SECONDS).toBeGreaterThan(ORBIT_LAP_SECONDS);
    // Same maths, longer lap: after the same time the planet has moved less.
    const a = orbitPoint(0, 6, 10, 300, false, 0.34, ORBIT_LAP_SECONDS);
    const b = orbitPoint(0, 6, 10, 300, false, 0.34, HOME_ORBIT_LAP_SECONDS);
    const start = orbitPoint(0, 6, 0, 300, false, 0.34);
    expect(Math.hypot(b.x - start.x, b.y - start.y)).toBeLessThan(Math.hypot(a.x - start.x, a.y - start.y));
  });
});

describe('StudioStrip', () => {
  it('shows the prompt pill and the game stages; the pill hands focus to the page prompt', async () => {
    await i18n.changeLanguage('en');
    const { container } = render(
      <div>
        <StudioStrip section="game" />
        <div className="cs-body"><textarea aria-label="idea" /></div>
      </div>,
    );
    expect(screen.getByTestId('v2-strip-game')).toBeInTheDocument();
    expect(screen.getByText('WIREFRAME')).toBeInTheDocument();
    expect(screen.getByText('PLAYABLE')).toBeInTheDocument();
    const field = container.querySelector('textarea')!;
    field.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByTestId('v2-prompt-pill'));
    expect(document.activeElement).toBe(field);
  });

  it('website strip reads "SINA is building…" in English and Persian', async () => {
    render(<StudioStrip section="web" />);
    expect(screen.getByText(enHome.demoV2.building)).toBeInTheDocument();
    cleanup();
    await i18n.changeLanguage('fa');
    render(<StudioStrip section="web" />);
    expect(screen.getByText(faHome.demoV2.building)).toBeInTheDocument();
  });

  it('renders nothing for app sections', () => {
    const { container } = render(<StudioStrip section="dashboard" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('OrbitHero', () => {
  it('shows the six worlds round the core; a tap opens that world', () => {
    const onWorld = vi.fn();
    render(<OrbitHero rtl={false} reduced lite onWorld={onWorld} />);
    for (const w of WORLDS) expect(screen.getByTestId(`orbit-planet-${w.key}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('orbit-planet-video'));
    expect(onWorld).toHaveBeenCalledWith(expect.objectContaining({ key: 'video' }));
  });
});

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import i18n from '../i18n/config';
import UniversePage from './UniversePage';
import WorldPage from './WorldPage';
import en from '../i18n/locales/cosmos.en.json';
import fa from '../i18n/locales/cosmos.fa.json';

beforeAll(() => {
  // jsdom has no canvas: the starfield and demos must cope with a missing 2D context.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(async () => { cleanup(); await act(async () => { await i18n.changeLanguage('en'); }); });

function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname}</output>; }

const renderAt = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/" element={<UniversePage home />} />
      <Route path="/universe" element={<UniversePage />} />
      <Route path="/world/:key" element={<WorldPage />} />
    </Routes>
    <Where />
  </MemoryRouter>,
);

describe('Universe (/universe)', () => {
  it('shows the seven worlds as named planet buttons and the founder section', () => {
    renderAt('/universe');
    for (const k of ['game', 'web', 'video', 'audio', 'character', 'threeD', 'image'] as const) {
      expect(screen.getByTestId(`cosmos-planet-${k}`)).toHaveAccessibleName(`Dive into ${en.cosmos.worlds[k].name}`);
    }
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(`${en.cosmos.universe.title1} ${en.cosmos.universe.title2}`);
    expect(screen.getByTestId('founder-section')).toBeInTheDocument();
    expect(screen.getByTestId('founder-silhouette')).toBeInTheDocument();
    expect(screen.getByText(en.cosmos.universe.orchestratorBody)).toBeInTheDocument();
  });

  it('clicking a planet dives into it, then opens that world', async () => {
    renderAt('/universe');
    fireEvent.click(screen.getByTestId('cosmos-planet-audio'));
    expect(screen.getByTestId('cosmos-dive')).toBeInTheDocument();
    expect(await screen.findByTestId('cosmos-world-audio', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/world/audio');
  });

  it('the world list below the ring dives too', async () => {
    renderAt('/universe');
    fireEvent.click(screen.getByTestId('cosmos-rail-threeD'));
    expect(await screen.findByTestId('cosmos-world-threeD', {}, { timeout: 3000 })).toBeInTheDocument();
  });
});

describe('World pages (/world/:key)', () => {
  it('show only their own capabilities and a link into their studio', () => {
    renderAt('/world/image');
    for (const c of en.cosmos.worlds.image.caps) expect(screen.getByText(c)).toBeInTheDocument();
    expect(screen.queryByText(en.cosmos.worlds.game.caps[0])).toBeNull();
    expect(screen.getByTestId('cosmos-open-studio')).toHaveAttribute('href', '/studio');
    expect(screen.queryByTestId('cosmos-early-chip')).toBeNull();
  });

  it('video world offers the Plus early-access chip and the animatic demo', async () => {
    renderAt('/world/video');
    expect(screen.getByTestId('cosmos-early-chip')).toHaveTextContent(en.cosmos.world.earlyChip);
    expect(await screen.findByTestId('demo-video', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('demo-video-preview')).toBeInTheDocument();
  });

  it('back zooms out of the planet and returns to the home orbit (/)', async () => {
    renderAt('/world/web');
    fireEvent.click(screen.getByTestId('cosmos-back'));
    expect(screen.getByTestId('cosmos-leave')).toBeInTheDocument();
    expect(await screen.findByTestId('cosmos-universe', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('cosmos-return')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('video world shows the moving Iron Warden film-strip hero', () => {
    renderAt('/world/video');
    expect(screen.getByTestId('video-hero')).toBeInTheDocument();
  });

  it('an unknown world goes back to the universe', async () => {
    renderAt('/world/nowhere');
    expect(await screen.findByTestId('cosmos-universe')).toBeInTheDocument();
  });

  it('speaks Persian', async () => {
    await act(async () => { await i18n.changeLanguage('fa'); });
    renderAt('/world/game');
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName(fa.cosmos.worlds.game.headline);
    expect(screen.getByTestId('cosmos-back')).toHaveTextContent(fa.cosmos.world.back);
  });
});

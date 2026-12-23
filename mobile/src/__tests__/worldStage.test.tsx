import React from 'react';
import { render, screen } from '@testing-library/react-native';
import i18n from '../i18n/config';
import WorldStage, { FEATURE_GLYPHS, countFrame, stageLayout } from '../components/worldStage/WorldStage';
import { timecode } from '../components/worldStage/VideoShowcase';
import { CASUAL_GENRES, GENRE_SHOTS, PRO_GAMES, VIDEO_SCENES } from '../media/showcase';
import GameplayReel, { holdMs, nextGame } from '../components/worldStage/GameplayReel';
import { KNOWN_GENRES, mergeGenres } from '../components/worldStage/GenreTiles';
import { VIDEO_WORLD_FILM } from '../media/worldFilms';
import { getWorld } from '../worlds';

const STEPS = ['Idea', 'Look', 'Face', 'Motion', 'Voice', 'Export'];

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

describe('WorldStage (features inside the scene, no numbered list)', () => {
  it('orbits the six features as glass chips with glyphs, never plain numbers', async () => {
    const view = await render(<WorldStage world={getWorld('game')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(screen.getByTestId('world-platform', { includeHiddenElements: true })).toBeTruthy();
    for (let i = 0; i < 6; i += 1) expect(screen.getByTestId(`world-step-${i}`, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('01', { includeHiddenElements: true })).toBeNull();
    for (const glyphs of Object.values(FEATURE_GLYPHS)) expect(glyphs.every((g) => !/^\d+$/.test(g))).toBe(true);
    expect(screen.getByTestId('world-chart', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('world-gauge', { includeHiddenElements: true })).toBeTruthy();
    await view.unmount();
  });

  it('puts the heroine fully in frame on the platform', () => {
    const L = stageLayout(390, 480);
    // her head (top of the figure) stays inside the hero with room to spare
    expect(L.platformY - L.figure).toBeGreaterThanOrEqual(20);
    expect(L.figure).toBeGreaterThan(200);
  });

  it('CHARACTER stands centred on the platform; 3D has sky traffic; VIDEO is a cinematic reel with the film slot in its strip', async () => {
    const a = await render(<WorldStage world={getWorld('character')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(screen.getByTestId('character-turntable', { includeHiddenElements: true })).toBeTruthy();
    // the figure is a real, explicitly sized box (no 1x1 anchor), centred over the platform
    const fig = screen.getByTestId('character-figure', { includeHiddenElements: true });
    expect(fig.props.style.width).toBeGreaterThan(80);
    expect(fig.props.style.height).toBeGreaterThan(200);
    const holder = screen.getByTestId('character-on-platform', { includeHiddenElements: true });
    expect(holder.props.style.alignItems).toBe('center');
    // VIEWS read-out shows the live view of the turn
    expect(screen.getByTestId('world-gauge-value', { includeHiddenElements: true }).props.children).toBe('1/8');
    await a.unmount();
    const b = await render(<WorldStage world={getWorld('threeD')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(screen.getByTestId('sky-traffic', { includeHiddenElements: true })).toBeTruthy();
    await b.unmount();
    const c = await render(<WorldStage world={getWorld('video')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(VIDEO_WORLD_FILM).toBeNull();
    expect(screen.getByTestId('video-showcase', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('video-scene-reel', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('video-film-strip', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('video-film-slot', { includeHiddenElements: true })).toBeTruthy();
    // the old box over the art is gone; the slot is one frame of the strip
    expect(screen.queryByText('Your film premieres here', { includeHiddenElements: true })).toBeNull();
    expect(screen.getAllByText('YOUR FILM', { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('world-platform', { includeHiddenElements: true })).toBeNull();
    for (let i = 0; i < 6; i += 1) expect(screen.getByTestId(`world-step-${i}`, { includeHiddenElements: true })).toBeTruthy();
    await c.unmount();
  });

  it('read-outs count up to their value, then breathe around it', () => {
    expect(countFrame(60, 0)).toBe(0);
    expect(countFrame(60, 700)).toBeGreaterThan(30);
    expect(countFrame(60, 1400)).toBeGreaterThanOrEqual(56);
    for (let ms = 1500; ms < 20000; ms += 777) {
      const v = countFrame(60, ms);
      expect(v).toBeGreaterThanOrEqual(53);
      expect(v).toBeLessThanOrEqual(67);
    }
  });

  it('video timecode runs at 24 fps', () => {
    expect(timecode(0)).toBe('00:00:00:00');
    expect(timecode(61.5)).toBe('00:01:01:12');
  });

  it('ships original showcase media: four film scenes and real builder captures', () => {
    expect(VIDEO_SCENES.map((s) => s.id)).toEqual(['titan', 'fleet', 'chase', 'dunes']);
    expect(Object.keys(GENRE_SHOTS).length).toBeGreaterThanOrEqual(6);
  });

  it('GAME showcase: the rally leads five pro clips; casual genres have no visuals', async () => {
    expect(PRO_GAMES.map((g) => g.id)).toEqual(['rally', 'fight', 'shooter', 'arena3d', 'runner3d']);
    for (const g of PRO_GAMES) expect(g.title.fa && g.title.en && g.genre.fa && g.genre.en).toBeTruthy();
    for (const c of CASUAL_GENRES) expect(GENRE_SHOTS[c]).toBeUndefined();
    expect(holdMs('rally')).toBeGreaterThan(holdMs('fight'));
    expect(nextGame(4)).toBe(0);
    const view = await render(<GameplayReel width={360} color="#FFB03A" light="#FFE3A8" active={false} />);
    // expo-video is installed, so jest renders live footage; the poster is only the no-video fallback.
    expect(screen.getByTestId('game-screen')).toBeTruthy();
    expect(screen.getByText('Desert Rally')).toBeTruthy();
    for (const g of PRO_GAMES) expect(screen.getByTestId(`game-thumb-${g.id}`)).toBeTruthy();
    await view.unmount();
  });
});

describe('game types', () => {
  it('shows the registry genres and keeps server ones first', () => {
    expect(KNOWN_GENRES.map((g) => g.id)).toEqual([
      'arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d', 'runner3d', 'match3', 'flyer2d', 'quiz', 'racing2d', 'tower_defense2d', 'slide_puzzle',
    ]);
    expect(mergeGenres([])).toBe(KNOWN_GENRES);
    const merged = mergeGenres([{ id: 'maze', label: { en: 'Maze', fa: 'هزارتو' }, summary: { en: '', fa: '' } }]);
    expect(merged[0].id).toBe('maze');
    expect(merged).toHaveLength(12);
  });
});

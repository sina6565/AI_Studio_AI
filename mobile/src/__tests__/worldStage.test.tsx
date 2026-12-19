import React from 'react';
import { render, screen } from '@testing-library/react-native';
import i18n from '../i18n/config';
import WorldStage, { FEATURE_GLYPHS, stageLayout } from '../components/worldStage/WorldStage';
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

  it('CHARACTER stands on the platform; 3D has sky traffic; VIDEO has the film slot', async () => {
    const a = await render(<WorldStage world={getWorld('character')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(screen.getByTestId('character-turntable', { includeHiddenElements: true })).toBeTruthy();
    await a.unmount();
    const b = await render(<WorldStage world={getWorld('threeD')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(screen.getByTestId('sky-traffic', { includeHiddenElements: true })).toBeTruthy();
    await b.unmount();
    const c = await render(<WorldStage world={getWorld('video')} steps={STEPS} width={390} height={480} active={false} stepsLabel="Route" />);
    expect(VIDEO_WORLD_FILM).toBeNull();
    expect(screen.getByTestId('video-film-slot', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('Your film premieres here', { includeHiddenElements: true })).toBeTruthy();
    await c.unmount();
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

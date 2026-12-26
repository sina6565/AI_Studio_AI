import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GENRE_COUNT, shotsForPath } from './SiteVisuals';

describe('site page visuals', () => {
  it('states the same genre count the Godot builder ships', () => {
    const reg = readFileSync(join(__dirname, '../../../../backend/src/game/godot/genres/registry.ts'), 'utf8');
    const list = reg.match(/export const GAME_GENRES = \[([^\]]*)\]/);
    expect(list).not.toBeNull();
    expect((list![1].match(/'[a-z0-9_]+'/g) || []).length).toBe(GENRE_COUNT);
  });
  it('uses real captures that exist for every page', () => {
    for (const p of ['/about', '/investors', '/partners', '/developers', '/terms', '/privacy', '/user-agreement', '/contact', '/support']) {
      const shots = shotsForPath(p);
      expect(shots).toHaveLength(3);
      for (const s of shots) expect(existsSync(join(__dirname, `../../../public/site/world-${s}.webp`))).toBe(true);
    }
  });
});

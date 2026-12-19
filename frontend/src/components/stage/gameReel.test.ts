import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_CLIPS, reelSlots } from './GameReel';
import { LIVE_GENRES } from './GenreTiles';
import { radarPoints, TRAITS } from './CharacterHud';

const pub = resolve(__dirname, '../../../public/stage/game');

describe('GAME world reel', () => {
  it('cycles three phones with the centre leading', () => {
    expect(reelSlots(0, 6)).toEqual([5, 0, 1]);
    expect(reelSlots(7, 6)).toEqual([0, 1, 2]);
    expect(reelSlots(-1, 6)).toEqual([4, 5, 0]);
  });
  it('only shows live genres and ships small real captures', () => {
    for (const c of GAME_CLIPS) {
      expect(LIVE_GENRES).toContain(c.genre);
      for (const f of [c.en, c.fa].filter(Boolean) as string[]) {
        const p = resolve(pub, f);
        expect(existsSync(p)).toBe(true);
        expect(statSync(p).size).toBeLessThan(60_000);
      }
    }
    expect(statSync(resolve(pub, 'portal.webm')).size).toBeLessThan(400_000);
    expect(existsSync(resolve(pub, 'portal.webp'))).toBe(true);
  });
});

describe('CHARACTER world HUD', () => {
  it('draws a radar polygon with one point per trait, top point straight up', () => {
    const pts = radarPoints(TRAITS.map(() => 1), 60, 60, 44).split(' ');
    expect(pts).toHaveLength(TRAITS.length);
    expect(pts[0]).toBe('60.0,16.0');
  });
});

import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { CASUAL_GENRES, PRO_CLIPS, PRO_GENRES, nextClip } from './GameReel';
import { LIVE_GENRES } from './GenreTiles';
import { radarPoints, TRAITS } from './CharacterHud';

const pub = resolve(__dirname, '../../../public/stage/game');

describe('GAME world showcase', () => {
  it('leads with the rally and rails five pro games', () => {
    expect(PRO_CLIPS.map((c) => c.id)).toEqual(['rally', 'fight', 'shooter', 'arena3d', 'runner3d']);
    expect(PRO_CLIPS[0].loops).toBeGreaterThan(1);
    expect(nextClip(0)).toBe(1);
    expect(nextClip(PRO_CLIPS.length - 1)).toBe(0);
    for (const c of PRO_CLIPS) expect(c.title.en && c.title.fa && c.genre.en && c.genre.fa).toBeTruthy();
  });
  it('ships small silent clips, posters and thumbs for every pro game', () => {
    for (const c of PRO_CLIPS) {
      const clip = resolve(pub, `${c.file}.mp4`);
      expect(existsSync(clip)).toBe(true);
      expect(statSync(clip).size).toBeLessThan(1_500_000);
      expect(statSync(resolve(pub, `${c.file}.webm`)).size).toBeLessThan(1_500_000);
      expect(statSync(resolve(pub, `${c.file}.webp`)).size).toBeLessThan(120_000);
      expect(statSync(resolve(pub, `${c.file}-thumb.webp`)).size).toBeLessThan(30_000);
    }
  });
  it('keeps casual genres as de-emphasised text, never as visuals', () => {
    expect(CASUAL_GENRES).toEqual(expect.arrayContaining(['match3', 'quiz', 'slide_puzzle', 'maze', 'memory_pairs', 'flyer2d']));
    for (const g of CASUAL_GENRES) expect(PRO_GENRES).not.toContain(g);
    expect([...PRO_GENRES, ...CASUAL_GENRES].sort()).toEqual([...LIVE_GENRES].sort());
    for (const old of ['match3.webp', 'quiz-en.webp', 'flyer2d.webp']) expect(existsSync(resolve(pub, old))).toBe(false);
  });
});

describe('CHARACTER world HUD', () => {
  it('draws a radar polygon with one point per trait, top point straight up', () => {
    const pts = radarPoints(TRAITS.map(() => 1), 60, 60, 44).split(' ');
    expect(pts).toHaveLength(TRAITS.length);
    expect(pts[0]).toBe('60.0,16.0');
  });
});

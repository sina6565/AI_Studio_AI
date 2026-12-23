import { describe, expect, it } from 'vitest';
import { REEL_GENRES, REEL_SHOT, duelBeat, duelHealth, reelGenreAt, roadCurve } from './gameReelMath';

describe('game reel (original live scenes)', () => {
  it('rotates fighting → rally → arcade like a broadcast', () => {
    expect(REEL_GENRES).toEqual(['fight', 'rally', 'arcade']);
    expect(reelGenreAt(0).genre).toBe('fight');
    expect(reelGenreAt(REEL_SHOT + 0.1).genre).toBe('rally');
    expect(reelGenreAt(REEL_SHOT * 2 + 0.1).genre).toBe('arcade');
    expect(reelGenreAt(REEL_SHOT * 3 + 0.1).genre).toBe('fight');
    expect(reelGenreAt(REEL_SHOT + 1.5).local).toBeCloseTo(1.5, 6);
    expect(reelGenreAt(-5).genre).toBe('fight');
  });

  it('can pin one scene (tabs)', () => {
    expect(reelGenreAt(100, 'arcade')).toMatchObject({ genre: 'arcade', index: 2 });
  });

  it('choreographs the duel: fighters alternate and each exchange has one hit window', () => {
    expect(duelBeat(0.1).attacker).toBe(0);
    expect(duelBeat(1.3).attacker).toBe(1);
    expect(duelBeat(0.56).hit).toBe(true);
    expect(duelBeat(0.2).hit).toBe(false);
    const [a, b] = duelHealth(0);
    expect(a).toBe(1);
    expect(b).toBe(1);
    const [a2, b2] = duelHealth(30);
    expect(a2).toBeGreaterThan(0);
    expect(b2).toBeGreaterThan(0);
    expect(a2).toBeLessThan(1);
  });

  it('draws a smooth rally road', () => {
    for (let z = 0; z < 5000; z += 10) {
      expect(Math.abs(roadCurve(z + 10) - roadCurve(z))).toBeLessThan(0.1);
      expect(Math.abs(roadCurve(z))).toBeLessThanOrEqual(1.35);
    }
  });
});

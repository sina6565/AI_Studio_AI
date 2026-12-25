import { describe, expect, it } from 'vitest';
import {
  DUEL_COMMIT_GAP,
  DUEL_CYCLE,
  DUEL_DODGE_GAP,
  HURTBOX,
  REEL_GENRES,
  REEL_SHOT,
  STRIKE_ACTIVE,
  arcadeShotHits,
  duelBeat,
  duelFrame,
  duelHealth,
  exchangeLands,
  limbTip,
  moveReach,
  reelGenreAt,
  roadCurve,
  strikeConnects,
} from './gameReelMath';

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

  describe('fight hit detection (owner bug 2026-12-25: hits landed out of reach)', () => {
    const mid = (STRIKE_ACTIVE[0] + STRIKE_ACTIVE[1]) / 2;

    it('an out-of-range kick does not register, an in-range kick does', () => {
      const reach = moveReach('kick');
      // foot fully extended but the opponent's front edge is past the toes
      expect(strikeConnects('kick', mid, reach + HURTBOX.front + 6)).toBe(false);
      expect(strikeConnects('kick', mid, DUEL_DODGE_GAP)).toBe(false);
      // same kick with the opponent inside reach
      expect(strikeConnects('kick', mid, DUEL_COMMIT_GAP)).toBe(true);
      expect(strikeConnects('kick', mid, reach + HURTBOX.front - 2)).toBe(true);
    });

    it('punches follow the same rule (jab and uppercut)', () => {
      expect(strikeConnects('jab', mid, 140)).toBe(false);
      expect(strikeConnects('jab', mid, DUEL_COMMIT_GAP)).toBe(true);
      expect(strikeConnects('uppercut', mid, 140)).toBe(false);
      expect(strikeConnects('uppercut', mid, DUEL_COMMIT_GAP)).toBe(true);
    });

    it('the limb hitbox exists only during active frames', () => {
      // in range, but wind-up and recovery never hit
      expect(strikeConnects('kick', 0.1, DUEL_COMMIT_GAP)).toBe(false);
      expect(strikeConnects('kick', STRIKE_ACTIVE[0] - 0.01, DUEL_COMMIT_GAP)).toBe(false);
      expect(strikeConnects('kick', STRIKE_ACTIVE[1] + 0.01, DUEL_COMMIT_GAP)).toBe(false);
      expect(strikeConnects('kick', 0.9, DUEL_COMMIT_GAP)).toBe(false);
    });

    it('an opponent standing behind the reach of the tip is not hit (no overlap past the body)', () => {
      expect(strikeConnects('jab', mid, 20)).toBe(false); // tip passes beyond the hurtbox back edge
    });

    it('the limb tip matches the drawing at full extension', () => {
      expect(limbTip('jab', 1)).toEqual({ x: 62, y: -92 });
      expect(limbTip('kick', 1)).toEqual({ x: 62, y: -58 });
    });

    it('every rendered hit frame is a real contact; dodged exchanges never hit', () => {
      let hits = 0;
      for (let t = 0; t < 30; t += 1 / 60) {
        const f = duelFrame(t);
        if (!f.hit) continue;
        hits += 1;
        expect(f.active).toBe(true);
        const near = f.gap - HURTBOX.front;
        expect(f.tip.x).toBeGreaterThanOrEqual(near);
        expect(f.tip.x).toBeLessThanOrEqual(f.gap + HURTBOX.back);
        expect(exchangeLands(f.exchange)).toBe(true);
      }
      expect(hits).toBeGreaterThan(0);
      expect(exchangeLands(4)).toBe(false);
      expect(exchangeLands(9)).toBe(false);
      for (let t = 4 * DUEL_CYCLE; t < 5 * DUEL_CYCLE; t += 0.01) expect(duelFrame(t).hit).toBe(false);
    });

    it('health drains only for strikes that landed', () => {
      // exchange 4 (fighter 0 attacks) is dodged: health is unchanged across it
      const before = duelHealth(4 * DUEL_CYCLE + 0.01);
      const after = duelHealth(5 * DUEL_CYCLE - 0.01);
      expect(after).toEqual(before);
      // a landed exchange (k=0, fighter 0 attacks) drains fighter 2 once its active frames start
      expect(duelHealth(0.1)[1]).toBe(1);
      expect(duelHealth(DUEL_CYCLE * 0.6)[1]).toBeLessThan(1);
    });
  });

  describe('arcade shooter hit detection uses the drawn shapes', () => {
    it('a bolt that passes beside an enemy does not pop it, one through it does', () => {
      // enemy at (200, 100); its widest half-width is 12 px
      expect(arcadeShotHits(200 + 16, 98, 110, 200, 100)).toBe(false); // old ±4%-of-width test hit this on a 480 px canvas
      expect(arcadeShotHits(200 + 6, 98, 110, 200, 100)).toBe(true);
      // near the tip of the triangle a sideways offset misses
      expect(arcadeShotHits(200 + 8, 108, 108, 200, 100)).toBe(false);
    });

    it('a fast bolt cannot tunnel through between frames', () => {
      expect(arcadeShotHits(200, 80, 120, 200, 100)).toBe(true);
      expect(arcadeShotHits(200, 40, 60, 200, 100)).toBe(false);
    });
  });

  it('draws a smooth rally road', () => {
    for (let z = 0; z < 5000; z += 10) {
      expect(Math.abs(roadCurve(z + 10) - roadCurve(z))).toBeLessThan(0.1);
      expect(Math.abs(roadCurve(z))).toBeLessThanOrEqual(1.35);
    }
  });
});

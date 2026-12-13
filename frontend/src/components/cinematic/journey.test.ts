import { describe, expect, it } from 'vitest';
import {
  DIVE_END, GLOW_CALM, GLOW_SETTLED, HAZE_TO, JOURNEY_TOTAL, WORLD_COUNT, coreFlash, damp,
  formationAge, formationGlow, hazeSpread, heroOpacity, journeyStage, portraitFit, worldContentOpacity,
  worldIndexAt, worldStart,
} from './journey';

describe('cinematic journey timeline', () => {
  it('shows the hero first and hides it during the dive', () => {
    expect(heroOpacity(0)).toBe(1);
    expect(heroOpacity(1.2)).toBe(0);
  });

  it('flashes the energy core only around the end of the dive', () => {
    expect(coreFlash(0.5)).toBe(0);
    expect(coreFlash(1.93)).toBeGreaterThan(0.9);
    expect(coreFlash(worldStart(0) + 0.6)).toBe(0);
  });

  it('reveals exactly one world at a time, in order', () => {
    for (let i = 0; i < WORLD_COUNT; i += 1) {
      const mid = worldStart(i) + 0.9;
      expect(worldIndexAt(mid)).toBe(i);
      expect(worldContentOpacity(mid, i)).toBe(1);
      for (let j = 0; j < WORLD_COUNT; j += 1) if (j !== i) expect(worldContentOpacity(mid, j)).toBe(0);
    }
    expect(worldIndexAt(DIVE_END - 0.01)).toBe(-1);
  });

  it('walks the journey bar from space to founder access', () => {
    expect(journeyStage(0)).toBe(0);
    expect(journeyStage(1.0)).toBe(1);
    expect(journeyStage(1.8)).toBe(2);
    expect(journeyStage(worldStart(1) + 0.5)).toBe(3);
    expect(journeyStage(worldStart(4) + 0.5)).toBe(4);
    expect(journeyStage(JOURNEY_TOTAL)).toBe(5);
  });

  it('damps toward the target independent of frame rate', () => {
    const a = damp(0, 1, 4, 1 / 60);
    let b = 0;
    for (let k = 0; k < 2; k += 1) b = damp(b, 1, 4, 1 / 120);
    expect(Math.abs(a - b)).toBeLessThan(1e-9);
  });

  it('forms the core with a strong glow that later calms down', () => {
    expect(formationAge(10, -1)).toBe(0);
    expect(formationAge(12, 10)).toBe(2);
    expect(formationGlow(0)).toBe(0);
    expect(formationGlow(2)).toBe(1);
    expect(formationGlow(GLOW_SETTLED + 5)).toBeCloseTo(GLOW_CALM, 6);
    // Monotonic calm-down after the peak: never flares back up.
    let prev = formationGlow(2);
    for (let a = 2; a < 20; a += 0.25) {
      const g = formationGlow(a);
      expect(g).toBeLessThanOrEqual(prev + 1e-9);
      prev = g;
    }
  });

  it('disperses the glow into the scene only after it has formed', () => {
    expect(hazeSpread(1)).toBe(0);
    expect(hazeSpread(HAZE_TO + 1)).toBe(1);
    expect(hazeSpread(8)).toBeGreaterThan(0);
    expect(hazeSpread(8)).toBeLessThan(1);
  });
});

describe('portraitFit', () => {
  const base = { reach: 8.5, verticalHalf: 7, halfTan: Math.tan((25 * Math.PI) / 180), aspect: 390 / 844 };

  it('is bound by the width on a tall phone and centres the core in the free band', () => {
    const { dist, center } = portraitFit({ ...base, top: 0.08, bottom: 0.58 });
    expect(dist).toBeCloseTo(base.reach / (base.halfTan * base.aspect * 0.985), 6);
    expect(center).toBeCloseTo(0.33, 6);
  });

  it('backs the camera off when the free band is short (360x640)', () => {
    const tall = portraitFit({ ...base, top: 0.08, bottom: 0.58 }).dist;
    const short = portraitFit({ ...base, aspect: 360 / 640, top: 0.11, bottom: 0.38 });
    expect(short.dist).toBeGreaterThan(tall);
    expect(short.center).toBeCloseTo(0.245, 6);
  });

  it('tolerates a swapped or degenerate band', () => {
    const a = portraitFit({ ...base, top: 0.6, bottom: 0.1 });
    const b = portraitFit({ ...base, top: 0.1, bottom: 0.6 });
    expect(a).toEqual(b);
    expect(Number.isFinite(portraitFit({ ...base, top: 0.5, bottom: 0.5 }).dist)).toBe(true);
  });
});

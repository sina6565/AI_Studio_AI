import { describe, expect, it } from 'vitest';
import {
  DIVE_END, JOURNEY_TOTAL, WORLD_COUNT, coreFlash, damp, heroOpacity, journeyStage, worldContentOpacity,
  worldFocusU, worldIndexAt, worldStart,
} from './journey';

describe('cinematic journey timeline', () => {
  it('shows the hero first and hides it on the way to the core', () => {
    expect(heroOpacity(0)).toBe(1);
    expect(heroOpacity(1.2)).toBe(0);
  });

  it('flashes the energy core only around the end of the dive', () => {
    expect(coreFlash(0.5)).toBe(0);
    expect(coreFlash(1.85)).toBeGreaterThan(0.9);
    expect(coreFlash(worldStart(0) + 0.6)).toBe(0);
  });

  it('opens exactly one world at a time, in order', () => {
    for (let i = 0; i < WORLD_COUNT; i += 1) {
      const mid = worldFocusU(i);
      expect(worldIndexAt(mid)).toBe(i);
      expect(worldContentOpacity(mid, i)).toBe(1);
      for (let j = 0; j < WORLD_COUNT; j += 1) if (j !== i) expect(worldContentOpacity(mid, j)).toBe(0);
    }
    expect(worldIndexAt(DIVE_END - 0.01)).toBe(-1);
  });

  it('walks the journey bar from space to founder access', () => {
    expect(journeyStage(0)).toBe(0);
    expect(journeyStage(0.9)).toBe(1);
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
});

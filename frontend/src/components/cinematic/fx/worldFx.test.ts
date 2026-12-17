import { describe, expect, it } from 'vitest';
import { WORLDS } from '../worlds';
import { WORLD_FX, fxDpr, letterbox, particleBudget, pickQuality, sectorNum, warpIntensity } from './worldFx';

describe('world identity (fx)', () => {
  it('gives every world its own weather, title motion and sound cue', () => {
    const keys = WORLDS.map((w) => w.key);
    expect(Object.keys(WORLD_FX).sort()).toEqual([...keys].sort());
    const uniq = (f: (k: (typeof keys)[number]) => string) => new Set(keys.map(f)).size;
    expect(uniq((k) => WORLD_FX[k].particles)).toBe(6);
    expect(uniq((k) => WORLD_FX[k].motion)).toBe(6);
    expect(uniq((k) => WORLD_FX[k].cue)).toBe(6);
    expect(keys.map((k) => WORLD_FX[k].sector)).toEqual(['S-01', 'S-02', 'S-03', 'S-04', 'S-05', 'S-06']);
  });

  it('follows the performance knobs: reduced motion off, low-end and Data Saver light', () => {
    expect(pickQuality({ reducedMotion: true, cores: 16, memoryGb: 16 })).toBe('off');
    expect(pickQuality({ reducedMotion: false, cores: 4 })).toBe('low');
    expect(pickQuality({ reducedMotion: false, cores: 8, memoryGb: 3 })).toBe('low');
    expect(pickQuality({ reducedMotion: false, cores: 12, saveData: true })).toBe('low');
    expect(pickQuality({ reducedMotion: false, cores: 12, memoryGb: 8 })).toBe('high');
    expect(fxDpr('high', 3)).toBe(1.25);
    expect(fxDpr('low', 3)).toBe(1);
    expect(particleBudget(WORLD_FX.game, 'low')).toBeLessThan(particleBudget(WORLD_FX.game, 'high'));
    expect(particleBudget(WORLD_FX.game, 'off')).toBe(0);
  });

  it('maps camera speed to warp and letterbox within bounds', () => {
    expect(warpIntensity(0, 0)).toBe(0);
    expect(warpIntensity(50, 50)).toBe(1);
    const mid = warpIntensity(1, 0.5);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(letterbox(0)).toBe(0);
    expect(letterbox(1)).toBeCloseTo(0.1);
    expect(sectorNum(0)).toBe('01');
  });
});

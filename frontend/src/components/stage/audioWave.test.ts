import { describe, expect, it } from 'vitest';
import { LANES, laneLevel, section } from './audioWave';

describe('AUDIO world timeline envelopes', () => {
  it('stays within 0..1 for every lane along the loop', () => {
    for (const l of LANES) for (let i = 0; i <= 400; i += 1) {
      const v = laneLevel(l, i / 400);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('has a quiet intro and a full drop', () => {
    expect(section(0.05)).toBeLessThan(section(0.3));
    expect(laneLevel('bass', 0.05)).toBe(0);
  });
});

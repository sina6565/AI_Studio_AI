import { describe, expect, it } from 'vitest';
import { PLANET_KIND_INDEX, WORLDS } from './worlds';

describe('cinematic worlds', () => {
  it('gives every world a real planet type and its own theme colour', () => {
    const colors = new Set(WORLDS.map((w) => w.color));
    expect(colors.size).toBe(WORLDS.length);
    for (const w of WORLDS) {
      expect(PLANET_KIND_INDEX[w.kind]).toBeTypeOf('number');
      expect(w.surface).toHaveLength(3);
      expect(w.night).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('rings at most two worlds, outside the planet surface', () => {
    const ringed = WORLDS.filter((w) => w.ring);
    expect(ringed.length).toBeGreaterThan(0);
    expect(ringed.length).toBeLessThanOrEqual(2);
    for (const w of ringed) {
      expect(w.ring!.inner).toBeGreaterThan(1);
      expect(w.ring!.outer).toBeGreaterThan(w.ring!.inner);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { WORLDS } from './worlds';

describe('cinematic worlds', () => {
  it('follows the owner order with illustrated art and six in-scene steps each', () => {
    expect(WORLDS.map((w) => w.key)).toEqual(['game', 'web', 'video', 'audio', 'character', 'threeD']);
    for (const w of WORLDS) {
      expect(w.planet).toMatch(/\/brand\/universe\/planet-.+\.webp$/);
      expect(w.scene).toMatch(/\/brand\/universe\/world-.+\.webp$/);
      expect(w.path).toHaveLength(6);
      for (const [x, y] of w.path) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(100);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(100);
      }
    }
  });

  it('links GAME and WEB to the real builders; the rest are coming soon', () => {
    expect(WORLDS.filter((w) => w.live).map((w) => w.key)).toEqual(['game', 'web']);
  });
});

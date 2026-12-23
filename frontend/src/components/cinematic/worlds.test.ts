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

  it('opens every world on its own working page (no coming-soon worlds left)', () => {
    expect(WORLDS.every((w) => w.live)).toBe(true);
    expect(Object.fromEntries(WORLDS.map((w) => [w.key, w.route]))).toEqual({
      game: '/studio?type=game', web: '/website-builder', video: '/studio/video',
      audio: '/studio/audio', character: '/studio/character', threeD: '/studio/asset3d',
    });
  });
});

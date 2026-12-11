/**
 * match3 (puzzle) and flyer2d (endless flyer): detection, presets and seeded
 * layout validation. The real Godot build + self-test of both genres runs in
 * engine-godot.integration.test.ts and CI (registry samples).
 */
import { detectGenre, gamePlanSchema, heuristicPlan } from '../src/game/godot/gamePlan';
import { FLYER_PRESETS, flyerLayout, maxClimb, validateFlyer } from '../src/game/godot/genres/flyer2d';
import { GEM_PALETTE, match3Layout } from '../src/game/godot/genres/match3';
import { genreDefinition } from '../src/game/godot/genres/registry';

describe('match3 + flyer2d detection', () => {
  it.each([
    ['a match-3 game with gems', 'match3'],
    ['match three puzzle in space', 'match3'],
    ['a 3D match 3 puzzle', 'match3'],
    ['candy crush style game', 'match3'],
    ['یک بازی پازل با جواهر', 'match3'],
    ['بازی جورچین سه‌تایی', 'match3'],
    ['flappy bird in the city', 'flyer2d'],
    ['an endless flyer through the clouds', 'flyer2d'],
    ['tap to flap helicopter game', 'flyer2d'],
    ['یک بازی پرواز با پرنده', 'flyer2d'],
    ['پرواز بی‌پایان در آسمان', 'flyer2d'],
    // unchanged neighbours
    ['endless runner in the desert, jump over cactus', 'runner2d'],
    ['a mario style platformer in a forest', 'platformer2d'],
    ['space shooter with alien waves', 'topdown_shooter2d'],
  ])('%s → %s', (prompt, genre) => {
    expect(detectGenre(prompt)).toBe(genre);
    expect(gamePlanSchema.safeParse(heuristicPlan(prompt)).success).toBe(true);
  });

  it('both are portrait 2D genres with Persian titles', () => {
    for (const id of ['match3', 'flyer2d'] as const) {
      expect(genreDefinition(id).orientation).toBe('portrait');
      expect(genreDefinition(id).dimension).toBe('2d');
    }
    expect(heuristicPlan('یک بازی پازل در کویر').title).toBe('پازل کویر');
    expect(heuristicPlan('یک بازی پرواز در جنگل').title).toBe('پرواز در جنگل');
  });
});

describe('match3 layout', () => {
  const plan = (difficulty: 'easy' | 'normal' | 'hard', levelLength = 12) => ({ ...heuristicPlan('match 3 puzzle'), difficulty, levelLength });

  it('derives moves and a target from difficulty, deterministically per seed', () => {
    const a = match3Layout(plan('normal'), 's1');
    expect(a).toEqual(match3Layout(plan('normal'), 's1'));
    expect(a.boardSeed).not.toBe(match3Layout(plan('normal'), 's2').boardSeed);
    expect(a.moves).toBe(24);
    expect(a.target).toBe(720);
    expect(match3Layout(plan('easy'), 's').target).toBeLessThan(a.target);
    expect(match3Layout(plan('hard'), 's').kinds).toBe(6);
    expect(match3Layout(plan('normal', 30), 's').moves).toBe(40);
    expect(match3Layout(plan('normal', 6), 's').moves).toBe(12);
  });

  it('ships six distinct gem colours', () => {
    expect(new Set(GEM_PALETTE).size).toBe(6);
    for (const c of GEM_PALETTE) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('flyer2d layout', () => {
  const plan = (difficulty: 'easy' | 'normal' | 'hard', levelLength = 12) => ({ ...heuristicPlan('flappy bird'), difficulty, levelLength });

  it('presets can always make the biggest climb they generate', () => {
    for (const p of Object.values(FLYER_PRESETS)) expect(p.maxDelta).toBeLessThanOrEqual(0.8 * maxClimb(p));
  });

  it('generates reachable gaps inside the playfield for many seeds', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      for (let i = 0; i < 40; i += 1) {
        const l = flyerLayout(plan(difficulty), `seed-${i}`);
        expect(() => validateFlyer(l)).not.toThrow();
        expect(l.estimatedFrames).toBeLessThan(3400);
      }
    }
  });

  it('caps the gate count to the self-test budget and reports it', () => {
    const l = flyerLayout(plan('easy', 30), 'long');
    expect(l.gaps.length).toBeLessThan(l.requested);
    expect(l.estimatedFrames).toBeLessThan(3400);
  });

  it('rejects a jump between gaps that the flyer cannot make', () => {
    const p = FLYER_PRESETS.normal;
    expect(() => validateFlyer({ physics: p, gaps: [{ y: 300, h: 300 }, { y: 300 + p.maxDelta + 50, h: 300 }] })).toThrow(/out of reach/);
    expect(() => validateFlyer({ physics: p, gaps: [{ y: 600, h: 120 }, { y: 600, h: 300 }] })).toThrow(/too small/);
  });
});

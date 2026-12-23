import { detectGenre, genreDefinition, GAME_GENRES } from '../src/game/godot/genres/registry';
import { slidePuzzleLayout } from '../src/game/godot/genres/slidePuzzle';
import { GENRE_BUILDERS } from '../src/game/godot/genres/builders';
import { GENRE_SCRIPTS } from '../src/game/godot/GodotGameBuilder';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import * as fs from 'fs';
import * as path from 'path';

const plan = (difficulty: 'easy' | 'normal' | 'hard', levelLength: number) => ({ difficulty, levelLength }) as any;

describe('slide_puzzle genre', () => {
  it('is registered with a builder and its vetted template', () => {
    expect(GAME_GENRES).toContain('slide_puzzle');
    expect(GENRE_BUILDERS.slide_puzzle).toBeDefined();
    expect(genreDefinition('slide_puzzle').orientation).toBe('portrait');
    expect(GENRE_SCRIPTS.slide_puzzle).toContain('slide_game');
  });

  it('detects sliding-puzzle prompts in English and Persian, and leaves match-3 alone', () => {
    expect(detectGenre('a sliding tile puzzle with numbers')).toBe('slide_puzzle');
    expect(detectGenre('classic 15 puzzle in space')).toBe('slide_puzzle');
    expect(detectGenre('یک بازی پازل لغزنده')).toBe('slide_puzzle');
    expect(detectGenre('a match 3 puzzle with candies')).toBe('match3');
    expect(detectGenre('a puzzle game with gems')).toBe('match3');
  });

  it('builds a bounded layout: 3x3 up to normal, 4x4 on hard, limit always above the scramble', () => {
    expect(slidePuzzleLayout(plan('easy', 10), 's1').size).toBe(3);
    expect(slidePuzzleLayout(plan('hard', 10), 's1').size).toBe(4);
    for (const len of [6, 12, 24, 40]) {
      const l = slidePuzzleLayout(plan('normal', len), 'seed');
      expect(l.scramble).toBeGreaterThanOrEqual(16);
      expect(l.scramble).toBeLessThanOrEqual(60);
      expect(l.moveLimit).toBeGreaterThan(l.scramble + 10);
      expect(l.boardSeed).toBeGreaterThan(0);
    }
    expect(slidePuzzleLayout(plan('normal', 12), 'a').boardSeed).not.toBe(slidePuzzleLayout(plan('normal', 12), 'b').boardSeed);
  });

  it('the vetted template passes the script policy lint and prints the pass marker', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../tools/godot-engine-runner/vetted/slide_game.gd'), 'utf8');
    expect(lintGdScript(src)).toEqual([]);
    expect(src).toContain('SINA_AUTOTEST_PASS genre=slide_puzzle');
  });
});

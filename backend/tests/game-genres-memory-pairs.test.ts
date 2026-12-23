import { detectGenre, genreDefinition, GAME_GENRES } from '../src/game/godot/genres/registry';
import { memoryPairsLayout } from '../src/game/godot/genres/memoryPairs';
import { GENRE_BUILDERS } from '../src/game/godot/genres/builders';
import { GENRE_SCRIPTS } from '../src/game/godot/GodotGameBuilder';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import * as fs from 'fs';
import * as path from 'path';

const plan = (difficulty: 'easy' | 'normal' | 'hard', levelLength: number) => ({ difficulty, levelLength }) as any;

describe('memory_pairs genre', () => {
  it('is registered with a builder and its vetted template', () => {
    expect(GAME_GENRES).toContain('memory_pairs');
    expect(GENRE_BUILDERS.memory_pairs).toBeDefined();
    expect(genreDefinition('memory_pairs').orientation).toBe('portrait');
    expect(GENRE_SCRIPTS.memory_pairs).toContain('memory_game');
  });

  it('detects memory-card prompts in English and Persian, and leaves match-3 and quiz alone', () => {
    expect(detectGenre('a memory card matching game with animals')).toBe('memory_pairs');
    expect(detectGenre('flip the cards and find the pairs')).toBe('memory_pairs');
    expect(detectGenre('یک بازی حافظه با کارت‌های یکسان')).toBe('memory_pairs');
    expect(detectGenre('a match 3 puzzle with candies')).toBe('match3');
    expect(detectGenre('a trivia quiz about space')).toBe('quiz');
  });

  it('builds a bounded layout: even card count, limit above the pair count', () => {
    expect(memoryPairsLayout(plan('easy', 10), 's1')).toMatchObject({ cols: 3, rows: 4, pairs: 6 });
    expect(memoryPairsLayout(plan('normal', 10), 's1').pairs).toBe(8);
    expect(memoryPairsLayout(plan('hard', 10), 's1').pairs).toBe(12);
    for (const d of ['easy', 'normal', 'hard'] as const) {
      for (const len of [6, 12, 24, 40]) {
        const l = memoryPairsLayout(plan(d, len), 'seed');
        expect((l.cols * l.rows) % 2).toBe(0);
        expect(l.turnLimit).toBeGreaterThanOrEqual(l.pairs * 2 + 4);
        expect(l.boardSeed).toBeGreaterThan(0);
      }
    }
    expect(memoryPairsLayout(plan('normal', 12), 'a').boardSeed).not.toBe(memoryPairsLayout(plan('normal', 12), 'b').boardSeed);
  });

  it('the vetted template passes the script policy lint and prints the pass marker', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../tools/godot-engine-runner/vetted/memory_game.gd'), 'utf8');
    expect(lintGdScript(src)).toEqual([]);
    expect(src).toContain('SINA_AUTOTEST_PASS genre=memory_pairs');
  });
});

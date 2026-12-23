import { detectGenre, genreDefinition, GAME_GENRES } from '../src/game/godot/genres/registry';
import { mazeLayout } from '../src/game/godot/genres/maze';
import { GENRE_BUILDERS } from '../src/game/godot/genres/builders';
import { GENRE_SCRIPTS } from '../src/game/godot/GodotGameBuilder';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import * as fs from 'fs';
import * as path from 'path';

const plan = (difficulty: 'easy' | 'normal' | 'hard', levelLength: number) => ({ difficulty, levelLength }) as any;

describe('maze genre', () => {
  it('is registered with a builder and its vetted template', () => {
    expect(GAME_GENRES).toContain('maze');
    expect(GENRE_BUILDERS.maze).toBeDefined();
    expect(genreDefinition('maze').orientation).toBe('portrait');
    expect(GENRE_SCRIPTS.maze).toContain('maze_game');
  });

  it('detects maze prompts in English and Persian', () => {
    expect(detectGenre('a maze game where I find the exit')).toBe('maze');
    expect(detectGenre('escape the labyrinth')).toBe('maze');
    expect(detectGenre('یک بازی هزارتو')).toBe('maze');
    expect(detectGenre('a sliding tile puzzle with numbers')).toBe('slide_puzzle');
  });

  it('builds a bounded layout with a generous step limit', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      for (const len of [6, 20, 40]) {
        const l = mazeLayout(plan(d, len), 'seed');
        expect(l.cols).toBeGreaterThanOrEqual(6);
        expect(l.cols).toBeLessThanOrEqual(12);
        expect(l.rows).toBeLessThanOrEqual(16);
        expect(l.moveLimit).toBeGreaterThanOrEqual(l.cols * l.rows);
        expect(l.gems).toBeGreaterThanOrEqual(3);
      }
    }
    expect(mazeLayout(plan('normal', 12), 'a').mazeSeed).not.toBe(mazeLayout(plan('normal', 12), 'b').mazeSeed);
  });

  it('the vetted template passes the script policy lint and prints the pass marker', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../tools/godot-engine-runner/vetted/maze_game.gd'), 'utf8');
    expect(lintGdScript(src)).toEqual([]);
    expect(src).toContain('SINA_AUTOTEST_PASS genre=maze');
  });
});

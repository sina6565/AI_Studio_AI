/**
 * Phase 1 game genres: planner genre detection (English + Persian), plan
 * schema (genre default, Persian text, strict text validation), seeded 2D
 * layout generation and its reachability validation, shooter arena
 * navigation checks, vetted templates and the bundled font asset.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ALLOWED_NODE_TYPES, FORBIDDEN_NODE_TYPES, propertyKind } from '../src/engine/catalog/nodeTypes';
import { LIBRARY_ASSETS } from '../src/engine/catalog/assets';
import { renderGamePage } from '../src/engine/adapters/godot/webPage';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import { VETTED_SCRIPT_IDS, toolSchemas } from '../src/engine/types';
import { GENRE_SCRIPTS, mixHex } from '../src/game/godot/GodotGameBuilder';
import { GAME_GENRES, detectGenre, gamePlanSchema, heuristicPlan, isSafeGameText } from '../src/game/godot/gamePlan';
import {
  SIDE_PHYSICS, SideLevel, generateShooterArena, generateSideLevel, simulateSide, validateShooterArena, validateSide,
} from '../src/game/godot/levels2d';
import { controlsHint } from '../src/game/godot/uiText';

const RUNNER_DIR = path.resolve(__dirname, '../../tools/godot-engine-runner');

describe('genre detection (keyword planner)', () => {
  it.each([
    ['A neon cyber city where I collect 12 data chips before time runs out', 'arena3d'],
    ['a forest adventure with 10 seeds', 'arena3d'],
    ['a mario style platformer in a forest', 'platformer2d'],
    ['side-scrolling jump game on ice platforms', 'platformer2d'],
    ['space shooter with alien waves', 'topdown_shooter2d'],
    ['top-down zombie game, shoot the enemies', 'topdown_shooter2d'],
    ['endless runner in the desert, jump over cactus', 'runner2d'],
    ['an auto-run dash through the neon city', 'runner2d'],
    ['make a 3D platformer', 'arena3d'],
    ['یک بازی پلتفرمر در جنگل', 'platformer2d'],
    ['بازی پرش روی سکوها', 'platformer2d'],
    ['بازی تیراندازی فضایی', 'topdown_shooter2d'],
    ['یک شوتر با دشمن‌های زیاد', 'topdown_shooter2d'],
    ['یک بازی دونده در شهر', 'runner2d'],
    ['بازی دویدن بی‌پایان در کویر', 'runner2d'],
    ['یک بازی سه بعدی فضایی با ۱۵ ستاره', 'arena3d'],
  ])('%s → %s', (prompt, genre) => {
    expect(detectGenre(prompt)).toBe(genre);
    const plan = heuristicPlan(prompt);
    expect(plan.genre).toBe(genre);
    expect(gamePlanSchema.safeParse(plan).success).toBe(true);
  });

  it('does not read unrelated Persian words as genre keywords', () => {
    // "بدون" (without) contains "بدو" (run!), "آبنبات" (candy) contains "آب" (water).
    expect(detectGenre('یک بازی بدون تایمر که ستاره جمع کنم')).toBe('arena3d');
    expect(heuristicPlan('سرزمین آبنبات').itemLabel).toBe('آب‌نبات‌ها');
  });

  it('writes in-game text in the prompt language and stays deterministic', () => {
    const fa = heuristicPlan('یک بازی پلتفرمر در جنگل با ۱۰ دانه');
    expect(fa).toEqual(heuristicPlan('یک بازی پلتفرمر در جنگل با ۱۰ دانه'));
    expect(fa.title).toBe('پرش در جنگل');
    expect(fa.itemLabel).toBe('دانه‌ها');
    expect(fa.winText).toBe('بردی!');
    expect(fa.collectibleCount).toBe(10);
    const en = heuristicPlan('hard endless runner in the desert');
    expect(en.title).toMatch(/^[A-Za-z0-9 ]+ Dash$/);
    expect(en.difficulty).toBe('hard');
    expect(heuristicPlan('a platformer', 'fa').itemLabel).toBe('هسته‌ها');
  });
});

describe('game plan schema', () => {
  const base = heuristicPlan('a mario style platformer in a forest');

  it('defaults a legacy (E1) plan without genre to arena3d', () => {
    const { genre, difficulty, levelLength, waves, lives, loseText, ...legacy } = heuristicPlan('A neon cyber city with 12 chips');
    void genre; void difficulty; void levelLength; void waves; void lives; void loseText;
    const parsed = gamePlanSchema.parse(legacy);
    expect(parsed.genre).toBe('arena3d');
    expect(parsed.difficulty).toBe('normal');
  });

  it('accepts Persian (with ZWNJ) and English text', () => {
    for (const text of ['ستاره‌ها', 'بردی!', 'You win!', "Time's up!", 'وقت تمام شد؟', 'Level 2: نبرد']) expect(isSafeGameText(text)).toBe(true);
    expect(gamePlanSchema.safeParse({ ...base, title: 'نبرد فضا', itemLabel: 'سکه‌ها', winText: 'بردی!', loseText: 'باختی!' }).success).toBe(true);
  });

  it.each([
    ['RTL override', 'abc\u202Edef'],
    ['LRM', 'abc\u200Edef'],
    ['Arabic letter mark', 'سلام\u061C'],
    ['isolate', '\u2067سلام\u2069'],
    ['newline', 'line1\nline2'],
    ['NUL', 'a\u0000b'],
    ['emoji', 'Stars ⭐'],
    ['Cyrillic', 'Привет'],
    ['quote/markup', 'a"b<c>'],
    ['percent', '100%'],
  ])('rejects %s in in-game text', (_name, text) => {
    expect(isSafeGameText(text)).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, itemLabel: text }).success).toBe(false);
  });

  it('enforces lengths, genres and numeric ranges', () => {
    expect(gamePlanSchema.safeParse({ ...base, title: 'x'.repeat(61) }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, itemLabel: 'ب'.repeat(21) }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, genre: 'mmorpg' }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, waves: 7 }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, levelLength: 31 }).success).toBe(false);
    expect(gamePlanSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
});

describe('side-view level generation and reachability', () => {
  const plan = (prompt: string, over: Record<string, unknown> = {}) => ({ ...heuristicPlan(prompt), ...over });

  it.each(['easy', 'normal', 'hard'] as const)('builds completable %s platformer and runner levels for many seeds', (difficulty) => {
    for (const genre of ['a platformer', 'an endless runner']) {
      for (let k = 0; k < 4; k += 1) {
        const level = generateSideLevel(plan(genre, { difficulty }), `seed-${difficulty}-${k}`);
        expect(level.platforms.length).toBeGreaterThanOrEqual(genre.includes('runner') ? 2 : 6);
        const run = validateSide(level, true);
        expect(run.ok).toBe(true);
        expect(run.collected).toBe(level.items.length);
        expect(level.referenceFrames).toBeLessThan(3300);
      }
    }
  });

  it('is deterministic for a seed and different across seeds', () => {
    const a = generateSideLevel(plan('a platformer'), 'job-1:Title');
    expect(generateSideLevel(plan('a platformer'), 'job-1:Title')).toEqual(a);
    expect(generateSideLevel(plan('a platformer'), 'job-2:Title').platforms).not.toEqual(a.platforms);
  });

  it('places every collectible on the walked path and keeps hazards on platforms', () => {
    const level = generateSideLevel(plan('a hard platformer with 20 embers', { difficulty: 'hard' }), 'items');
    expect(level.items).toHaveLength(20);
    for (const h of level.hazards) {
      expect(level.platforms.some((p) => h.x >= p.x && h.x + h.w <= p.x + p.w && h.y + h.h === p.y)).toBe(true);
    }
  });

  it('shortens a level that would not fit the self-test frame budget', () => {
    const level = generateSideLevel(plan('an easy platformer', { difficulty: 'easy', levelLength: 30 }), 'long');
    expect(level.platforms.length).toBeLessThan(30);
    expect(level.referenceFrames).toBeLessThan(3300);
  });

  const handMade = (gap: number, rise = 0): Pick<SideLevel, 'physics' | 'platforms' | 'hazards' | 'items' | 'goal' | 'spawn' | 'fallLimit'> => ({
    physics: SIDE_PHYSICS.normal,
    platforms: [{ x: 0, y: 520, w: 400, h: 240 }, { x: 400 + gap, y: 520 - rise, w: 400, h: 240 + rise }],
    hazards: [], items: [], goal: { x: 400 + gap + 300, y: 360 - rise, w: 24, h: 160 }, spawn: { x: 80, y: 495 }, fallLimit: 1000,
  });

  it('accepts a jumpable gap and rejects gaps and steps the jump cannot make', () => {
    expect(simulateSide(handMade(120)).ok).toBe(true);
    expect(simulateSide(handMade(120, 60)).ok).toBe(true);
    const tooFar = simulateSide(handMade(400));
    expect(tooFar.ok).toBe(false);
    expect(tooFar.reason).toMatch(/fell|side/);
    const tooHigh = simulateSide(handMade(80, 200));
    expect(tooHigh.ok).toBe(false);
    expect(tooHigh.reason).toMatch(/side|corner/);
  });

  it('rejects a hazard that is too tall to jump over', () => {
    const level = { ...handMade(0), platforms: [{ x: 0, y: 520, w: 1200, h: 240 }], goal: { x: 1100, y: 360, w: 24, h: 160 } };
    expect(simulateSide({ ...level, hazards: [{ x: 500, y: 490, w: 40, h: 30, style: 'spikes' as const }] }).ok).toBe(true);
    const wall = simulateSide({ ...level, hazards: [{ x: 500, y: 300, w: 40, h: 220, style: 'block' as const }] });
    expect(wall.ok).toBe(false);
    expect(wall.reason).toMatch(/hazard/);
  });

  it('requires timing slack: every jump must also work when triggered a little early or late', () => {
    // A gap right at the edge of the jump distance passes with perfect timing only.
    let edge = 120;
    while (simulateSide(handMade(edge + 4)).ok) edge += 4;
    expect(simulateSide(handMade(edge)).ok).toBe(true);
    expect(validateSide(handMade(edge), false).ok).toBe(false);
  });
});

describe('top-down shooter arena', () => {
  it.each(['easy', 'normal', 'hard'] as const)('%s arenas keep every spawn reachable and fit the frame budget', (difficulty) => {
    for (let k = 0; k < 8; k += 1) {
      const arena = generateShooterArena({ ...heuristicPlan('a shooter'), difficulty, obstacleCount: 10, waves: 6 }, `arena-${k}`);
      expect(validateShooterArena(arena).ok).toBe(true);
      expect(arena.estimatedFrames).toBeLessThanOrEqual(3300);
      expect(arena.waves).toBeGreaterThanOrEqual(1);
    }
  });

  it('rejects an arena where obstacles wall a spawn point off', () => {
    const arena = generateShooterArena({ ...heuristicPlan('a shooter'), obstacleCount: 0 }, 'walled');
    const s = arena.spawns[0];
    const ring = [
      { x: s.x - 80, y: s.y - 80, w: 160, h: 20 }, { x: s.x - 80, y: s.y + 60, w: 160, h: 20 },
      { x: s.x - 80, y: s.y - 80, w: 20, h: 160 }, { x: s.x + 60, y: s.y - 80, w: 20, h: 160 },
    ];
    const check = validateShooterArena({ ...arena, obstacles: ring });
    expect(check.ok).toBe(false);
    expect(check.reason).toMatch(/spawn 0/);
  });
});

describe('vetted templates, allowlist and assets', () => {
  it('every genre uses only vetted scripts that exist and pass the policy lint', () => {
    for (const genre of GAME_GENRES) {
      for (const id of GENRE_SCRIPTS[genre]) {
        expect(VETTED_SCRIPT_IDS).toContain(id);
        const source = fs.readFileSync(path.join(RUNNER_DIR, 'vetted', `${id}.gd`), 'utf8');
        expect(lintGdScript(source)).toEqual([]);
      }
    }
    for (const id of VETTED_SCRIPT_IDS) expect(fs.existsSync(path.join(RUNNER_DIR, 'vetted', `${id}.gd`))).toBe(true);
  });

  it('every 2D game manager supports the headless self-test markers', () => {
    for (const id of ['side_game_2d', 'shooter_game_2d']) {
      const source = fs.readFileSync(path.join(RUNNER_DIR, 'vetted', `${id}.gd`), 'utf8');
      expect(source).toContain('--sina-autotest');
      expect(source).toContain('SINA_AUTOTEST_PASS');
      expect(source).toContain('SINA_AUTOTEST_FAIL');
    }
  });

  it('extends the node allowlist only with Camera2D view settings', () => {
    expect(propertyKind('Camera2D', 'position_smoothing_enabled')).toBe('bool');
    expect(propertyKind('Camera2D', 'limit_right')).toBe('int');
    for (const forbidden of FORBIDDEN_NODE_TYPES) expect(ALLOWED_NODE_TYPES as readonly string[]).not.toContain(forbidden);
  });

  it('ships the Vazirmatn font pinned by SHA-256 with its OFL licence', () => {
    for (const file of LIBRARY_ASSETS.font_vazirmatn.files) {
      const data = fs.readFileSync(path.join(RUNNER_DIR, 'assets', file.source));
      expect(crypto.createHash('sha256').update(data).digest('hex')).toBe(file.sha256);
    }
    expect(LIBRARY_ASSETS.font_vazirmatn.license).toBe('OFL-1.1');
    expect(fs.readFileSync(path.join(RUNNER_DIR, 'assets/fonts/Vazirmatn-OFL.txt'), 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(toolSchemas['engine.asset_from_library'].safeParse({ projectId: 'p1', asset: 'font_vazirmatn' }).success).toBe(true);
    expect(toolSchemas['engine.asset_from_library'].safeParse({ projectId: 'p1', asset: '../../etc/passwd' }).success).toBe(false);
  });

  it('keeps retired vetted scripts so older games can still be restored', () => {
    expect(fs.existsSync(path.join(RUNNER_DIR, 'vetted-legacy', 'game_manager.e1.gd'))).toBe(true);
  });

  it('renders the game page with the genre controls hint, escaped', () => {
    const html = renderGamePage({ title: 'نبرد <فضا>', subtitle: 'a & b', language: 'fa', pckSize: 1, wasmSize: 1, controlsHint: controlsHint('topdown_shooter2d', 'fa') });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('نبرد &lt;فضا&gt;');
    expect(html).toContain('a &amp; b — حرکت');
  });

  it('mixes theme colours into valid hex values', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#ff0000', '#0000ff', 0, 0.5)).toBe('#ff000080');
  });
});

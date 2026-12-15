/**
 * tower_defense2d — grid tower defense (portrait). The enemy path is a seeded
 * snake from the top row to the bottom row of an 8 x 12 board; build slots are
 * the free squares touching the path. Economy and enemy numbers come from SINA
 * presets per difficulty; the number of waves is capped so the self-test
 * (autopilot building and upgrading towers, game at 3x speed) fits its budget.
 */
import type { GamePlan } from '../gamePlan';
import { hashString } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex, seededRandom } from './sceneKit';
import type { GenreBuilder } from './types';

export interface TdPreset { lives: number; startGold: number; enemyHp: number; speed: number; waveSize: number }
export interface TdLayout { path: Array<[number, number]>; slots: Array<[number, number]>; waves: number; preset: TdPreset; estimatedFrames: number }

export const TD_PRESETS: Record<GamePlan['difficulty'], TdPreset> = {
  easy: { lives: 15, startGold: 150, enemyHp: 2, speed: 60, waveSize: 6 },
  normal: { lives: 10, startGold: 120, enemyHp: 3, speed: 70, waveSize: 7 },
  hard: { lives: 8, startGold: 110, enemyHp: 4, speed: 78, waveSize: 8 },
};
export const TD_COLS = 8;
export const TD_ROWS = 12;
const CELL = 80;
const TIME_SCALE = 3;
const FRAME_BUDGET = 3300;

export function tdPath(seed: string): Array<[number, number]> {
  const rand = seededRandom(hashString(`td:${seed}`));
  let col = 1 + Math.floor(rand() * (TD_COLS - 2));
  const path: Array<[number, number]> = [[col, 0]];
  for (let row = 0; row < TD_ROWS - 1; row += 1) {
    if (row % 2 === 1 && rand() < 0.85) {
      let target = col;
      for (let guard = 0; guard < 20 && Math.abs(target - col) < 2; guard += 1) target = Math.floor(rand() * TD_COLS);
      const step = target > col ? 1 : -1;
      while (col !== target) { col += step; path.push([col, row]); }
    }
    path.push([col, row + 1]);
  }
  return path;
}

export function tdSlots(path: Array<[number, number]>): Array<[number, number]> {
  const onPath = new Set(path.map(([c, r]) => `${c}:${r}`));
  const slots: Array<[number, number]> = [];
  for (let r = 0; r < TD_ROWS; r += 1) {
    for (let c = 0; c < TD_COLS; c += 1) {
      if (onPath.has(`${c}:${r}`)) continue;
      if (path.some(([pc, pr]) => Math.max(Math.abs(pc - c), Math.abs(pr - r)) === 1)) slots.push([c, r]);
    }
  }
  return slots;
}

/**
 * Game seconds for W waves: first break 3 s, 4 s between waves, a spawn every
 * 0.9 s, and the last enemy of a wave walking ~60 % of the path before the
 * towers stop it (a wave that leaks walks further, but then the run fails anyway).
 */
export function tdGameSeconds(preset: TdPreset, pathCells: number, waves: number): number {
  const pathPx = (pathCells + 1) * CELL;
  let t = 3;
  for (let w = 1; w <= waves; w += 1) {
    const n = preset.waveSize + 2 * (w - 1);
    t += n * 0.9 + (0.6 * pathPx) / (preset.speed + 5 * (w - 1)) + 4;
  }
  return t;
}

export function tdLayout(plan: GamePlan, seed: string): TdLayout {
  const preset = TD_PRESETS[plan.difficulty];
  const path = tdPath(seed);
  const slots = tdSlots(path);
  let waves = Math.max(3, Math.min(8, plan.waves + 2));
  const frames = (w: number): number => Math.ceil((tdGameSeconds(preset, path.length, w) * 60) / TIME_SCALE);
  while (waves > 2 && frames(waves) > FRAME_BUDGET) waves -= 1;
  const layout = { path, slots, waves, preset, estimatedFrames: frames(waves) };
  validateTd(layout);
  return layout;
}

export function validateTd(l: { path: Array<[number, number]>; slots: Array<[number, number]> }): void {
  const { path, slots } = l;
  if (path[0][1] !== 0 || path[path.length - 1][1] !== TD_ROWS - 1) throw new Error('path must run from the top row to the bottom row');
  const seen = new Set<string>();
  path.forEach(([c, r], i) => {
    if (c < 0 || c >= TD_COLS || r < 0 || r >= TD_ROWS) throw new Error(`path cell ${c}:${r} is off the board`);
    const key = `${c}:${r}`;
    if (seen.has(key)) throw new Error(`path visits ${key} twice`);
    seen.add(key);
    if (i > 0 && Math.abs(c - path[i - 1][0]) + Math.abs(r - path[i - 1][1]) !== 1) throw new Error(`path jumps at cell ${i}`);
  });
  if (slots.length < 8) throw new Error(`only ${slots.length} build slots next to the path`);
}

export const towerDefenseBuilder: GenreBuilder<TdLayout> = {
  prepare: (plan, seed, warn) => {
    const l = tdLayout(plan, seed);
    if (l.waves < Math.max(3, Math.min(8, plan.waves + 2))) warn(`Waves reduced to ${l.waves} to fit the self-test time budget.`);
    return l;
  },
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const c = plan.colors;
    const fa = language === 'fa';
    await api.backdrop();
    await api.node('.', 'Node2D', 'Board');
    await api.hud([], { top: 100, width: 330 });
    await api.attach('Board', 'td_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      path_cells: l.path.map(([x, y]) => `${x}:${y}`).join(','), slot_cells: l.slots.map(([x, y]) => `${x}:${y}`).join(','),
      cols: TD_COLS, rows: TD_ROWS, cell: CELL, waves: l.waves, lives: l.preset.lives, start_gold: l.preset.startGold,
      enemy_hp: l.preset.enemyHp, enemy_speed: l.preset.speed, wave_size: l.preset.waveSize,
      ground_color: { color: mixHex(c.floor, '#1d3b2a', 0.3) }, path_color: { color: mixHex(c.wall, '#b08a5a', 0.4) },
      tower_color: { color: c.player }, enemy_color: { color: c.obstacle === c.floor ? mixHex(c.obstacle, '#ff3050', 0.6) : mixHex(c.obstacle, '#ff3050', 0.35) }, shot_color: { color: c.item },
      gold_word: words.gold, wave_word: words.wave, lives_word: words.lives,
      build_hint: fa ? 'برای ساختن برج، خانه‌ی خالی کنار مسیر را لمس کنید' : 'Tap a free square next to the path to build a tower',
      win_text: plan.winText, lose_text: plan.loseText || (fa ? 'باختی!' : 'Game over'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): builds and upgrades towers through real board taps and restarts through the end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'tower_defense2d', still_epsilon: 6 });
  },
  summary: (l) => ({ pathCells: l.path.length, slots: l.slots.length, waves: l.waves, estimatedFrames: l.estimatedFrames }),
  selfTest: (l) => ({ frames: Math.min(3600, l.estimatedFrames + 250), timeoutMs: 60000 }),
};

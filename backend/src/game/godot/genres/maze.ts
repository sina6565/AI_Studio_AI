/**
 * maze — seeded perfect-maze walk (portrait). Grid size and the step limit come
 * from SINA presets per difficulty; the model only picks difficulty /
 * levelLength / colours / text. The vetted template carves the maze with a
 * seeded depth-first walk (always solvable) and its self-test autopilot walks
 * the shortest route within the step limit.
 */
import { hashString } from '../gamePlan';
import type { GamePlan } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex } from './sceneKit';
import type { GenreBuilder } from './types';

export interface MazeLayout { cols: number; rows: number; gems: number; moveLimit: number; mazeSeed: number }

const BASE: Record<GamePlan['difficulty'], { cols: number; rows: number }> = {
  easy: { cols: 6, rows: 8 },
  normal: { cols: 8, rows: 10 },
  hard: { cols: 10, rows: 13 },
};

export function mazeLayout(plan: GamePlan, seed: string): MazeLayout {
  const base = BASE[plan.difficulty];
  // levelLength 6..40 widens the maze by up to 2 columns / 3 rows over the preset.
  const extra = Math.max(0, Math.min(3, Math.round((plan.levelLength - 6) / 11)));
  const cols = Math.min(12, base.cols + Math.min(2, extra));
  const rows = Math.min(16, base.rows + extra);
  const gems = Math.max(3, Math.min(12, Math.round((cols * rows) / 12)));
  // Generous: the shortest route in a perfect maze is below cols*rows, wandering is allowed.
  const moveLimit = cols * rows * 3;
  if (moveLimit < cols * rows) throw new Error(`maze limit ${moveLimit} is too small for ${cols}x${rows}`);
  return { cols, rows, gems, moveLimit, mazeSeed: (hashString(`maze:${seed}`) % 999983) + 1 };
}

export const mazeBuilder: GenreBuilder<MazeLayout> = {
  prepare: (plan, seed) => mazeLayout(plan, seed),
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const fa = language === 'fa';
    await api.backdrop();
    await api.node('.', 'Node2D', 'Board');
    await api.hud([], { top: 100, width: 330 });
    await api.attach('Board', 'maze_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      cols: l.cols, rows: l.rows, gems: l.gems, move_limit: l.moveLimit, maze_seed: l.mazeSeed,
      wall_color: { color: mixHex(plan.colors.wall, plan.colors.light, 0.5) }, floor_color: { color: mixHex(plan.colors.sky, '#000000', 0.35, 0.82) },
      player_color: { color: plan.colors.player }, gem_color: { color: plan.colors.item }, exit_color: { color: mixHex(plan.colors.light, '#5dff8a', 0.6) },
      steps_word: fa ? 'گام' : 'Steps', gems_word: fa ? 'جواهر' : 'Gems',
      win_text: plan.winText, lose_text: plan.loseText || (fa ? 'گام‌ها تمام شد!' : 'Out of steps'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): taps beside the player through real touches (mostly along the shortest route, sometimes random, so walls get bumped and steps run out) and restarts through the end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'maze', still_epsilon: 6 });
  },
  summary: (l) => ({ cols: l.cols, rows: l.rows, moveLimit: l.moveLimit }),
  selfTest: () => ({ frames: 3600, timeoutMs: 60000 }),
};

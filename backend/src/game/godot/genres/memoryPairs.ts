/**
 * memory_pairs — memory card matching (portrait). The board size comes from
 * SINA presets per difficulty and the turn limit from the pair count plus a
 * little slack from levelLength; the model only picks difficulty /
 * levelLength / colours / text. The vetted template deals two cards per
 * symbol from a seed, and its self-test autopilot (perfect memory) proves
 * the board can be cleared within the limit.
 */
import { hashString } from '../gamePlan';
import type { GamePlan } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex } from './sceneKit';
import type { GenreBuilder } from './types';

export interface MemoryPairsLayout { cols: number; rows: number; pairs: number; turnLimit: number; boardSeed: number }

const BOARD: Record<GamePlan['difficulty'], { cols: number; rows: number }> = {
  easy: { cols: 3, rows: 4 },
  normal: { cols: 4, rows: 4 },
  hard: { cols: 4, rows: 6 },
};

export function memoryPairsLayout(plan: GamePlan, seed: string): MemoryPairsLayout {
  const { cols, rows } = BOARD[plan.difficulty];
  const pairs = (cols * rows) / 2;
  // levelLength 6..40 → 0..5 extra turns of slack.
  const slack = Math.max(0, Math.min(5, Math.round((plan.levelLength - 6) / 7)));
  // A perfect-memory player needs at most ~1.6x the pairs; the limit is 2x + 4 + slack.
  const turnLimit = pairs * 2 + 4 + slack;
  const layout = { cols, rows, pairs, turnLimit, boardSeed: (hashString(`memory:${seed}`) % 999983) + 1 };
  if (layout.turnLimit < pairs + 2) throw new Error(`memory turn limit ${layout.turnLimit} is too small for ${pairs} pairs`);
  return layout;
}

export const memoryPairsBuilder: GenreBuilder<MemoryPairsLayout> = {
  prepare: (plan, seed) => memoryPairsLayout(plan, seed),
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const fa = language === 'fa';
    await api.backdrop();
    await api.node('.', 'Node2D', 'Board');
    await api.hud([], { top: 100, width: 330 });
    await api.attach('Board', 'memory_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      cols: l.cols, rows: l.rows, turn_limit: l.turnLimit, board_seed: l.boardSeed,
      tile_color: { color: mixHex(plan.colors.sky, '#4cc9f0', 0.55) }, tile_color_end: { color: plan.colors.item },
      board_color: { color: mixHex(plan.colors.sky, '#000000', 0.35, 0.82) }, frame_color: { color: mixHex(plan.colors.wall, plan.colors.light, 0.4) },
      turns_word: fa ? 'نوبت' : 'Turns', pairs_word: fa ? 'جفت' : 'Pairs',
      win_text: plan.winText, lose_text: plan.loseText || (fa ? 'نوبت‌ها تمام شد!' : 'Out of turns'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): taps cards through real touches and restarts through the end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'memory_pairs', still_epsilon: 6 });
  },
  summary: (l) => ({ cols: l.cols, rows: l.rows, pairs: l.pairs, turnLimit: l.turnLimit }),
  selfTest: () => ({ frames: 3600, timeoutMs: 60000 }),
};

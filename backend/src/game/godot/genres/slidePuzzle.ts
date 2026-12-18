/**
 * slide_puzzle — sliding-tile puzzle (portrait). Board size, scramble depth
 * and the move limit come from SINA presets per difficulty; the model only
 * picks difficulty / levelLength / colours / text. The vetted template
 * scrambles the board from the solved state by legal moves only (seeded), so
 * every board is solvable, and its self-test autopilot proves it by undoing
 * the scramble within the move limit.
 */
import { hashString } from '../gamePlan';
import type { GamePlan } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex } from './sceneKit';
import type { GenreBuilder } from './types';

export interface SlidePuzzleLayout { size: number; scramble: number; moveLimit: number; boardSeed: number }

const SIZE: Record<GamePlan['difficulty'], number> = { easy: 3, normal: 3, hard: 4 };

export function slidePuzzleLayout(plan: GamePlan, seed: string): SlidePuzzleLayout {
  const size = SIZE[plan.difficulty];
  // levelLength 6..40 → 16..60 scramble moves (at most 60: boards stay playable on a phone).
  const scramble = Math.max(16, Math.min(60, Math.round(plan.levelLength * 1.5) + 8));
  const moveLimit = scramble * 3 + 30;
  const layout = { size, scramble, moveLimit, boardSeed: (hashString(`slide:${seed}`) % 999983) + 1 };
  if (layout.moveLimit < layout.scramble + 10) throw new Error(`slide puzzle limit ${layout.moveLimit} is too small for ${layout.scramble} scramble moves`);
  return layout;
}

export const slidePuzzleBuilder: GenreBuilder<SlidePuzzleLayout> = {
  prepare: (plan, seed) => slidePuzzleLayout(plan, seed),
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    const fa = language === 'fa';
    await api.backdrop();
    await api.node('.', 'Node2D', 'Board');
    await api.hud([], { top: 100, width: 330 });
    await api.attach('Board', 'slide_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      size: l.size, scramble: l.scramble, move_limit: l.moveLimit, board_seed: l.boardSeed,
      tile_color: { color: mixHex(plan.colors.sky, '#4cc9f0', 0.55) }, tile_color_end: { color: plan.colors.item },
      board_color: { color: mixHex(plan.colors.sky, '#000000', 0.35, 0.82) }, frame_color: { color: mixHex(plan.colors.wall, plan.colors.light, 0.4) },
      moves_word: words.moves, tiles_word: fa ? 'سر جای خود' : 'In place',
      win_text: plan.winText, lose_text: plan.loseText || (fa ? 'حرکت‌ها تمام شد!' : 'Out of moves'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): taps tiles through real touches (some taps land off the gap's row/column) and restarts through the end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'slide_puzzle', still_epsilon: 6 });
  },
  summary: (l) => ({ size: l.size, scramble: l.scramble, moveLimit: l.moveLimit }),
  selfTest: () => ({ frames: 3600, timeoutMs: 60000 }),
};

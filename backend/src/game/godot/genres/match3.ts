/**
 * match3 — match-3 puzzle (portrait). Board size, gem kinds, moves and the
 * target score come from SINA presets per difficulty; the model only picks
 * difficulty / levelLength / colours / text. The board itself is generated
 * in the vetted template from a seed (deterministic, no starting matches, at
 * least one valid swap, reshuffled when stuck) and the self-test autopilot
 * proves the target is reachable within the moves.
 */
import { hashString } from '../gamePlan';
import type { GamePlan } from '../gamePlan';
import { uiWords } from '../uiText';
import { mixHex } from './sceneKit';
import type { GenreBuilder } from './types';

export interface Match3Layout { cols: number; rows: number; kinds: number; moves: number; target: number; boardSeed: number }

/** Points per move the target asks for (greedy play clears ≥3 gems = 30 points per move before cascades). */
const PER_MOVE: Record<GamePlan['difficulty'], number> = { easy: 22, normal: 30, hard: 38 };
const KINDS: Record<GamePlan['difficulty'], number> = { easy: 5, normal: 5, hard: 6 };
/** Six well-separated gem colours; each kind also has its own shape. */
export const GEM_PALETTE = ['#ff5a5f', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#f8f9fa'];

export function match3Layout(plan: GamePlan, seed: string): Match3Layout {
  const moves = Math.max(12, Math.min(40, plan.levelLength * 2));
  const target = Math.max(100, Math.round((moves * PER_MOVE[plan.difficulty]) / 10) * 10);
  const layout = { cols: 7, rows: 8, kinds: KINDS[plan.difficulty], moves, target, boardSeed: (hashString(seed) % 999983) + 1 };
  if (layout.target > layout.moves * 60) throw new Error(`match3 target ${layout.target} is out of reach in ${layout.moves} moves`);
  return layout;
}

export const match3Builder: GenreBuilder<Match3Layout> = {
  prepare: (plan, seed) => match3Layout(plan, seed),
  async scene(api, l) {
    const { plan, language } = api;
    const words = uiWords(language);
    await api.backdrop();
    await api.node('.', 'Node2D', 'Board');
    await api.hud([], { top: 100, width: 330 });
    await api.attach('Board', 'match3_game', {
      hud_path: { nodePath: '../HUD' }, score_label_path: { nodePath: '../HUD/Score' }, status_label_path: { nodePath: '../HUD/Status' }, message_label_path: { nodePath: '../HUD/Message' },
      cols: l.cols, rows: l.rows, kinds: l.kinds, moves: l.moves, target_score: l.target, board_seed: l.boardSeed,
      palette: GEM_PALETTE.join(','),
      board_color: { color: mixHex(plan.colors.sky, '#000000', 0.35, 0.82) }, frame_color: { color: mixHex(plan.colors.wall, plan.colors.light, 0.4) },
      score_word: words.score, moves_word: words.moves, target_word: words.target,
      win_text: plan.winText, lose_text: plan.loseText || (language === 'fa' ? 'حرکت‌ها تمام شد!' : 'Out of moves'), restart_hint: words.restart,
    });
    // Soak probe (inert in normal play): swaps gems through real touch taps on the board and restarts through the end-screen tap.
    await api.node('.', 'Node', 'Soak');
    await api.attach('Soak', 'soak_probe', { genre: 'match3', still_epsilon: 6 });
  },
  summary: (l) => ({ cols: l.cols, rows: l.rows, kinds: l.kinds, moves: l.moves, target: l.target }),
  selfTest: () => ({ frames: 3600, timeoutMs: 60000 }),
};

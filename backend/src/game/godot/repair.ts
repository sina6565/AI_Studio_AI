/**
 * E2 repair loop over the DATA plan (never over code).
 *
 * When a build fails its gates (layout validation, scene edits, script check
 * or the headless self-test, including runtime errors that exit 0), SINA turns
 * the failure into a normalised signature and a small, deterministic plan
 * change, then rebuilds. At most MAX_REPAIRS repairs run, and the loop stops
 * early when the same diagnostic signature comes back (the change did not
 * help, so trying again would only burn time).
 *
 * Model-authored GDScript stays off (GODOT_ALLOW_MODEL_SCRIPTS=false): the
 * repairs only touch numbers in the zod-validated plan.
 */
import { Diagnostic } from '../../engine/types';
import { GamePlan, GameGenre } from './gamePlan';

export const MAX_REPAIRS = 3;

export interface BuildFailure {
  /** GodotBuildError code: LAYOUT_INVALID, SELF_TEST_FAILED, RUNTIME_ERRORS, SCENE_EDITS_FAILED, ... */
  code: string;
  message: string;
  diagnostics: Diagnostic[];
  markers?: string[];
}

export interface RepairRecord {
  attempt: number;
  code: string;
  signature: string;
  change: string;
}

/** Codes a data-plan change can plausibly fix. Anything else (engine missing, budget) fails at once. */
const REPAIRABLE = new Set(['LAYOUT_INVALID', 'SELF_TEST_FAILED', 'RUNTIME_ERRORS', 'SCENE_EDITS_FAILED', 'ENGINE_TOOL_FAILED', 'TEST_FAILED']);

export function isRepairable(failure: BuildFailure): boolean {
  return REPAIRABLE.has(failure.code);
}

/**
 * Stable signature of a failure: code + failing marker + error diagnostics,
 * with numbers, paths of temp dirs and node indexes removed so the same root
 * cause yields the same signature on a re-seeded level.
 */
export function failureSignature(failure: BuildFailure): string {
  const norm = (text: string): string => text
    .replace(/\/[^\s'"]*\/(projects|tmp)\/[^\s'"]*/g, '<path>')
    .replace(/\d+(\.\d+)?/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  const fail = (failure.markers || []).find((m) => m.startsWith('SINA_AUTOTEST_FAIL'));
  const errors = failure.diagnostics
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.file || ''}:${d.line ?? ''}:${norm(d.message)}`)
    .sort()
    .slice(0, 5);
  return [failure.code, fail ? norm(fail) : '', ...errors].join(' | ');
}

const EASIER: Record<GamePlan['difficulty'], GamePlan['difficulty']> = { hard: 'normal', normal: 'easy', easy: 'easy' };

function shorter(plan: GamePlan, factor: number): number {
  return Math.max(6, Math.floor(plan.levelLength * factor));
}

/**
 * The plan change for one failure. Returns null when there is nothing left
 * to change. Every repair also re-seeds the layout (the caller adds the
 * attempt number to the seed).
 */
export function repairPlan(plan: GamePlan, failure: BuildFailure): { plan: GamePlan; change: string } | null {
  const next: GamePlan = { ...plan, colors: { ...plan.colors } };
  const changes: string[] = [];
  const genre: GameGenre = plan.genre;
  const fail = (failure.markers || []).find((m) => m.startsWith('SINA_AUTOTEST_FAIL')) || '';
  const timedOut = failure.code === 'SELF_TEST_FAILED' && !fail;

  if (failure.code === 'LAYOUT_INVALID' || timedOut) {
    if (next.levelLength > 6) { next.levelLength = shorter(plan, 0.75); changes.push(`levelLength ${plan.levelLength}→${next.levelLength}`); }
    if (genre === 'topdown_shooter2d' && next.waves > 1) { next.waves -= 1; changes.push(`waves ${plan.waves}→${next.waves}`); }
  }
  if (next.difficulty !== 'easy' && failure.code !== 'LAYOUT_INVALID') {
    next.difficulty = EASIER[plan.difficulty];
    changes.push(`difficulty ${plan.difficulty}→${next.difficulty}`);
  } else if (failure.code === 'SELF_TEST_FAILED' || failure.code === 'TEST_FAILED') {
    if (genre === 'arena3d' && next.obstacleCount > 0) { next.obstacleCount = Math.floor(plan.obstacleCount / 2); changes.push(`obstacleCount ${plan.obstacleCount}→${next.obstacleCount}`); }
    if (genre === 'arena3d' && next.timeLimitSeconds > 0) { next.timeLimitSeconds = 0; changes.push('timer off'); }
    if (genre !== 'arena3d' && next.levelLength > 6 && !changes.some((c) => c.startsWith('levelLength'))) { next.levelLength = shorter(plan, 0.8); changes.push(`levelLength ${plan.levelLength}→${next.levelLength}`); }
  }
  if (genre === 'arena3d' && next.collectibleCount > 6 && /collected|pickup/i.test(fail)) {
    next.collectibleCount = Math.max(6, Math.floor(plan.collectibleCount * 0.75));
    changes.push(`collectibleCount ${plan.collectibleCount}→${next.collectibleCount}`);
  }
  changes.push('new layout seed');
  // A re-seed alone is still a real change for seeded layouts; the repeated-signature rule stops a useless loop.
  return { plan: next, change: changes.join(', ') };
}

/**
 * Soak test quality gate (Phase 2).
 *
 * After the self-test has proven a game winnable and the web pack has been
 * exported, the EXPORTED pack is played headless for a bounded number of
 * physics frames (default 30 s of game time at a fixed 60 fps, so it runs
 * faster than real time) by the vetted soak probe (soak_probe.gd) with seeded
 * random + scripted inputs, restarts from the end screen, and on-screen touch
 * buttons. The probe checks NaN positions, players/enemies escaping the level
 * bounds, softlocks (no movement and no score/lives/health change) and physics
 * stalls. Here we turn its markers plus the engine log into one verdict: a job
 * is completed only when the soak is clean.
 */
import { Diagnostic } from '../../engine/types';
import { hashString } from './gamePlan';

export const SOAK_DEFAULT_SECONDS = 30;

/** Soak length in seconds of game time (GAME_SOAK_SECONDS, 5–45). */
export function soakSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.GAME_SOAK_SECONDS);
  return Number.isFinite(value) && value >= 5 && value <= 45 ? Math.floor(value) : SOAK_DEFAULT_SECONDS;
}

/** Deterministic soak seed for a job (a rebuild of the same job replays the same inputs). */
export function soakSeed(jobId: string): number {
  return (hashString(`soak:${jobId}`) % 2000000000) + 1;
}

export interface SoakReport {
  /** True when the soak passed, or when it was skipped (see skipped): a skipped soak does not block the job. */
  clean: boolean;
  /** Why the soak was not run (genre without a soak probe yet). */
  skipped?: string;
  /** Why the soak is not clean (first failing check), absent when clean. */
  reason?: string;
  seed: number;
  framesTarget: number;
  frames: number;
  restarts: number;
  wins: number;
  losses: number;
  touches: number;
  maxFrameMs: number;
  stalls: number;
  durationMs?: number;
  peakRssMb?: number;
  errors: string[];
  warnings: string[];
  screenshots: { status: 'captured' | 'skipped'; reason?: string; files: string[] };
}

function numberField(line: string | undefined, key: string): number {
  if (!line) return 0;
  const m = line.match(new RegExp(`(?:^|\\s)${key}=(-?[0-9.]+)`));
  return m ? Number(m[1]) : 0;
}

/**
 * Verdict from one soak run. Clean only when the probe printed SINA_SOAK_PASS,
 * the run exited normally within its timeout, and the log has no errors and
 * no warnings raised by the game's own scripts (res://…).
 */
export function evaluateSoak(args: {
  markers: string[];
  diagnostics: Diagnostic[];
  exitCode: number | null;
  timedOut: boolean;
  seed: number;
  framesTarget: number;
  durationMs?: number;
  peakRssMb?: number;
  screenshotFiles?: string[];
  memoryLimitMb?: number;
}): SoakReport {
  const { markers } = args;
  const stats = markers.find((m) => m.startsWith('SINA_SOAK_STATS'));
  const pass = markers.find((m) => m.startsWith('SINA_SOAK_PASS'));
  const fail = markers.find((m) => m.startsWith('SINA_SOAK_FAIL'));
  const shotSkip = markers.find((m) => m.startsWith('SINA_SOAK_SHOTS skipped'));
  const errors = args.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file ? `${d.file}${d.line ? `:${d.line}` : ''}: ` : ''}${d.message}`);
  const scriptWarnings = args.diagnostics.filter((d) => d.severity === 'warning' && (d.file || '').startsWith('res://'));
  const warnings = args.diagnostics.filter((d) => d.severity === 'warning').map((d) => `${d.file ? `${d.file}${d.line ? `:${d.line}` : ''}: ` : ''}${d.message}`);
  let reason: string | undefined;
  if (args.timedOut) reason = 'soak run timed out';
  else if (fail) reason = fail.replace(/^SINA_SOAK_FAIL\s*/, '').replace(/^reason=/, '');
  else if (errors.length) reason = `engine error: ${errors[0].slice(0, 200)}`;
  else if (scriptWarnings.length) reason = `script warning: ${scriptWarnings[0].message.slice(0, 200)}`;
  else if (!pass) reason = 'the soak probe did not report a verdict';
  else if (args.exitCode !== 0) reason = `engine exited with code ${args.exitCode}`;
  else if (args.memoryLimitMb && args.peakRssMb && args.peakRssMb > args.memoryLimitMb) reason = `peak memory ${args.peakRssMb} MB over the ${args.memoryLimitMb} MB budget`;
  const files = args.screenshotFiles || [];
  return {
    clean: !reason,
    ...(reason ? { reason } : {}),
    seed: args.seed,
    framesTarget: args.framesTarget,
    frames: numberField(stats, 'frames'),
    restarts: numberField(stats, 'restarts'),
    wins: numberField(stats, 'wins'),
    losses: numberField(stats, 'losses'),
    touches: numberField(stats, 'touches'),
    maxFrameMs: numberField(stats, 'max_frame_ms'),
    stalls: numberField(stats, 'stalls'),
    durationMs: args.durationMs,
    peakRssMb: args.peakRssMb,
    errors: errors.slice(0, 10),
    warnings: warnings.slice(0, 10),
    screenshots: files.length
      ? { status: 'captured', files }
      : { status: 'skipped', reason: shotSkip ? (shotSkip.match(/reason=(\S+)/)?.[1] || 'unavailable') : 'no renderer', files: [] },
  };
}

/** Report for a genre that has no soak probe yet: the gate is not run and the job says so. */
export function skippedSoak(seed: number, reason: string): SoakReport {
  return {
    clean: true, skipped: reason, seed, framesTarget: 0, frames: 0, restarts: 0, wins: 0, losses: 0, touches: 0, maxFrameMs: 0, stalls: 0,
    errors: [], warnings: [], screenshots: { status: 'skipped', reason: 'soak not run', files: [] },
  };
}

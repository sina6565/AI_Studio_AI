/**
 * Model-proposed acceptance assertions for the game builder agent.
 *
 * The model may add a few checks on top of SINA's own gates. They are DATA
 * (never code), validated here, and checked against what the headless
 * self-test actually printed (the SINA_AUTOTEST_PASS marker's key=value
 * numbers), the seeded layout summary and the run's peak memory. SINA's own
 * gates (pass marker, no runtime errors, soak) always apply as well; a model
 * assertion can only make a build stricter, never looser.
 */
import { z } from 'zod';
import type { GameGenre } from '../genres/registry';

export const MAX_MODEL_ASSERTIONS = 8;

/** Numbers each genre's vetted manager prints on SINA_AUTOTEST_PASS (see tools/godot-engine-runner templates). */
export const PASS_METRICS: Record<GameGenre, readonly string[]> = {
  arena3d: ['collected', 'total'],
  platformer2d: ['collected', 'total', 'frames'],
  runner2d: ['collected', 'total', 'frames'],
  runner3d: ['pickups', 'total', 'frames'],
  topdown_shooter2d: ['waves', 'kills', 'health', 'frames'],
  match3: ['score', 'target', 'moves_used', 'cleared', 'shuffles', 'frames'],
  flyer2d: ['gates', 'score', 'hits', 'frames'],
  quiz: ['questions', 'correct', 'score', 'frames'],
  edu_learn: ['questions', 'correct', 'score', 'rival', 'frames'],
  racing2d: ['laps', 'place', 'time', 'offtrack', 'frames'],
  tower_defense2d: ['waves', 'kills', 'leaks', 'towers', 'frames'],
  slide_puzzle: ['size', 'scramble', 'moves_used', 'limit', 'frames'],
  memory_pairs: ['pairs', 'turns_used', 'limit', 'frames'],
  maze: ['cols', 'rows', 'steps_used', 'limit', 'gems_found', 'frames'],
};

const op = z.enum(['>=', '<=', '==', '>', '<']);
const id = z.string().regex(/^[a-z0-9_-]{1,40}$/, 'id: 1-40 chars of a-z, 0-9, _ or -');
const metricName = z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,31}$/);

export const modelAssertionSchema = z.discriminatedUnion('kind', [
  z.object({ id, kind: z.literal('pass_metric'), metric: metricName, op, value: z.number().finite() }).strict(),
  z.object({ id, kind: z.literal('layout'), metric: metricName, op, value: z.number().finite() }).strict(),
  z.object({ id, kind: z.literal('max_peak_rss_mb'), value: z.number().min(32).max(512) }).strict(),
]);
export type ModelAssertion = z.infer<typeof modelAssertionSchema>;

export interface AssertionResult { id: string; ok: boolean; actual?: number; message: string }

/** key=value numbers from the SINA_AUTOTEST_PASS marker (e.g. "collected=8 total=8 frames=900"). */
export function passMetrics(markers: string[]): Record<string, number> {
  const pass = markers.find((m) => m.startsWith('SINA_AUTOTEST_PASS'));
  const out: Record<string, number> = {};
  if (!pass) return out;
  for (const match of pass.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)=(-?\d+(?:\.\d+)?)/g)) out[match[1]] = Number(match[2]);
  return out;
}

/**
 * Validate a model's assertion list for a genre. Unknown pass metrics (or
 * layout metrics not in the last layout summary, when one is known) are
 * rejected with a reason the model can read; duplicates by id keep the first.
 */
export function validateAssertions(raw: unknown, genre: GameGenre, layoutKeys?: string[]): { accepted: ModelAssertion[]; rejected: Array<{ index: number; reason: string }> } {
  const accepted: ModelAssertion[] = [];
  const rejected: Array<{ index: number; reason: string }> = [];
  const list = Array.isArray(raw) ? raw : [];
  if (!Array.isArray(raw)) rejected.push({ index: -1, reason: 'assertions must be an array' });
  list.forEach((item, index) => {
    if (accepted.length >= MAX_MODEL_ASSERTIONS) { rejected.push({ index, reason: `at most ${MAX_MODEL_ASSERTIONS} assertions` }); return; }
    const parsed = modelAssertionSchema.safeParse(item);
    if (!parsed.success) { rejected.push({ index, reason: parsed.error.issues[0]?.message || 'invalid assertion' }); return; }
    const a = parsed.data;
    if (accepted.some((b) => b.id === a.id)) { rejected.push({ index, reason: `duplicate id ${a.id}` }); return; }
    if (a.kind === 'pass_metric' && !PASS_METRICS[genre].includes(a.metric)) {
      rejected.push({ index, reason: `${genre} reports only these pass metrics: ${PASS_METRICS[genre].join(', ')}` }); return;
    }
    if (a.kind === 'layout' && layoutKeys && !layoutKeys.includes(a.metric)) {
      rejected.push({ index, reason: `layout metrics for this game: ${layoutKeys.join(', ') || 'none'}` }); return;
    }
    accepted.push(a);
  });
  return { accepted, rejected };
}

function compare(actual: number, o: z.infer<typeof op>, value: number): boolean {
  switch (o) {
    case '>=': return actual >= value;
    case '<=': return actual <= value;
    case '>': return actual > value;
    case '<': return actual < value;
    default: return Math.abs(actual - value) < 1e-9;
  }
}

/** Check assertions against a finished self-test run. */
export function checkAssertions(assertions: ModelAssertion[], run: { markers: string[]; layout?: Record<string, unknown>; peakRssMb?: number }): AssertionResult[] {
  const metrics = passMetrics(run.markers);
  return assertions.map((a) => {
    if (a.kind === 'max_peak_rss_mb') {
      if (typeof run.peakRssMb !== 'number') return { id: a.id, ok: true, message: 'peak memory not measured on this host (not enforced)' };
      const ok = run.peakRssMb <= a.value;
      return { id: a.id, ok, actual: run.peakRssMb, message: `peak RSS ${run.peakRssMb} MB ${ok ? '<=' : '>'} ${a.value} MB` };
    }
    const source = a.kind === 'pass_metric' ? metrics : (run.layout || {});
    const actual = source[a.metric];
    if (typeof actual !== 'number' || !Number.isFinite(actual)) {
      return { id: a.id, ok: false, message: a.kind === 'pass_metric' ? `the self-test did not report ${a.metric} (no pass marker?)` : `layout has no metric ${a.metric}` };
    }
    const ok = compare(actual, a.op, a.value);
    return { id: a.id, ok, actual, message: `${a.metric} = ${actual} ${ok ? 'meets' : 'fails'} ${a.op} ${a.value}` };
  });
}

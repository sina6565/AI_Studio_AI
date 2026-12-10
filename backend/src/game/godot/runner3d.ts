/**
 * Seeded track for the 3D lane runner (runner3d), generated and validated by
 * SINA's TypeScript before any Godot node is created.
 *
 * The hero runs along -Z on three lanes. The track is a list of rows; each
 * row puts obstacles in some lanes:
 *   - "block": a wall filling the lane (change lane)
 *   - "low":   a low barrier (jump over it)
 *   - "high":  a bar at head height (slide under it)
 * Rules every generated track must satisfy (validateRunnerTrack):
 *   1. every row leaves at least one lane with NO obstacle at all (a free lane);
 *   2. rows are far enough apart that a two-lane move finishes before the next
 *      row at the top speed (lane change + reaction distance);
 *   3. coins never sit on an obstacle and stay inside a lane;
 *   4. the finish is reachable inside the headless self-test frame budget.
 * Physics numbers come from fixed presets per difficulty, never from the model.
 * The Godot headless self-test (runner_player_3d.gd autopilot) then replays
 * the track with the real engine.
 */
import { GamePlan, hashString } from './gamePlan';

export type RunnerObstacleKind = 'block' | 'low' | 'high';
export type Difficulty = GamePlan['difficulty'];

export interface RunnerPhysics {
  forwardSpeed: number;
  maxSpeed: number;
  speedGain: number;
  laneWidth: number;
  laneCount: number;
  laneChangeSpeed: number;
  jumpVelocity: number;
  gravity: number;
  slideTime: number;
}

export const RUNNER_PHYSICS: Record<Difficulty, RunnerPhysics> = {
  easy: { forwardSpeed: 9, maxSpeed: 13, speedGain: 0.1, laneWidth: 2, laneCount: 3, laneChangeSpeed: 14, jumpVelocity: 7.5, gravity: 21.5, slideTime: 0.8 },
  normal: { forwardSpeed: 10, maxSpeed: 15, speedGain: 0.15, laneWidth: 2, laneCount: 3, laneChangeSpeed: 14, jumpVelocity: 7.5, gravity: 21.5, slideTime: 0.8 },
  hard: { forwardSpeed: 11.5, maxSpeed: 17, speedGain: 0.2, laneWidth: 2, laneCount: 3, laneChangeSpeed: 15, jumpVelocity: 7.5, gravity: 21.5, slideTime: 0.8 },
};

/** Row spacing in metres per difficulty (minimum, random extra). */
const ROW_SPACING: Record<Difficulty, { min: number; extra: number; doubleChance: number; kinds: RunnerObstacleKind[] }> = {
  easy: { min: 16, extra: 8, doubleChance: 0.15, kinds: ['block', 'block', 'low', 'high'] },
  normal: { min: 14, extra: 7, doubleChance: 0.35, kinds: ['block', 'block', 'low', 'low', 'high'] },
  hard: { min: 13, extra: 5, doubleChance: 0.55, kinds: ['block', 'low', 'high'] },
};

export const RUNNER_FPS = 60;
/** engine.run_headless allows 3600 frames; keep headroom for boot and the finish. */
export const RUNNER_FRAME_BUDGET = 3300;
/** First row starts this far from the spawn; the last row ends this far before the finish. */
export const RUNNER_START_CLEAR = 24;
export const RUNNER_END_CLEAR = 18;
export const RUNNER_MIN_DISTANCE = 120;
export const RUNNER_MAX_DISTANCE = 420;
export const OBSTACLE_DEPTH = 0.6;

export interface RunnerObstacle { lane: number; kind: RunnerObstacleKind; z: number }
export interface RunnerRow { z: number; obstacles: RunnerObstacle[] }
export interface RunnerCoin { lane: number; z: number; y: number }

export interface RunnerTrack {
  genre: 'runner3d';
  physics: RunnerPhysics;
  rows: RunnerRow[];
  coins: RunnerCoin[];
  /** Positive distance to the finish line (the finish is at z = -distance). */
  distance: number;
  /** Frames the hero needs to reach the finish at the preset speeds (no stops). */
  estimatedFrames: number;
  requestedCoins: number;
}

export function laneX(physics: RunnerPhysics, lane: number): number {
  return Math.round((lane - (physics.laneCount - 1) / 2) * physics.laneWidth * 1000) / 1000;
}

/** Frames to cover `distance` metres with the preset acceleration (mirrors runner_player_3d.gd). */
export function framesToCover(physics: RunnerPhysics, distance: number): number {
  let speed = physics.forwardSpeed;
  let z = 0;
  let frames = 0;
  const dt = 1 / RUNNER_FPS;
  while (z < distance && frames < 100000) {
    speed = Math.min(physics.maxSpeed, speed + physics.speedGain * dt);
    z += speed * dt;
    frames += 1;
  }
  return frames;
}

/** Minimum gap between rows: two lane changes plus reaction distance at top speed. */
export function minRowGap(physics: RunnerPhysics): number {
  const laneChangeSeconds = (2 * physics.laneWidth) / physics.laneChangeSpeed;
  return Math.ceil(physics.maxSpeed * (laneChangeSeconds + 0.35) + 2 * OBSTACLE_DEPTH + 4);
}

export function runnerDistance(plan: Pick<GamePlan, 'levelLength'>): number {
  return Math.max(RUNNER_MIN_DISTANCE, Math.min(RUNNER_MAX_DISTANCE, plan.levelLength * 25));
}

export interface TrackCheck { ok: boolean; reason?: string }

export function validateRunnerTrack(track: RunnerTrack): TrackCheck {
  const ph = track.physics;
  const gap = minRowGap(ph);
  let previous = -RUNNER_START_CLEAR + gap;
  for (let i = 0; i < track.rows.length; i += 1) {
    const row = track.rows[i];
    const lanes = new Set(row.obstacles.map((o) => o.lane));
    if (row.obstacles.some((o) => o.lane < 0 || o.lane >= ph.laneCount || !Number.isInteger(o.lane))) return { ok: false, reason: `row ${i + 1}: obstacle outside the lanes` };
    if (lanes.size !== row.obstacles.length) return { ok: false, reason: `row ${i + 1}: two obstacles in one lane` };
    if (lanes.size >= ph.laneCount) return { ok: false, reason: `row ${i + 1}: no free lane` };
    if (row.obstacles.some((o) => o.z !== row.z)) return { ok: false, reason: `row ${i + 1}: obstacles not aligned with the row` };
    if (row.z > -RUNNER_START_CLEAR + 1e-6) return { ok: false, reason: `row ${i + 1}: too close to the spawn` };
    if (row.z < -(track.distance - RUNNER_END_CLEAR) - 1e-6) return { ok: false, reason: `row ${i + 1}: past the finish clearance` };
    if (previous - row.z < gap - 1e-6) return { ok: false, reason: `row ${i + 1}: only ${Math.round(previous - row.z)} m after the previous row (needs ${gap} m)` };
    previous = row.z;
  }
  for (const coin of track.coins) {
    if (coin.lane < 0 || coin.lane >= ph.laneCount) return { ok: false, reason: 'coin outside the lanes' };
    const clash = track.rows.some((row) => Math.abs(row.z - coin.z) < 2.5 && row.obstacles.some((o) => o.lane === coin.lane));
    if (clash) return { ok: false, reason: 'coin on an obstacle' };
  }
  if (track.estimatedFrames > RUNNER_FRAME_BUDGET) return { ok: false, reason: `finish needs ${track.estimatedFrames} frames (budget ${RUNNER_FRAME_BUDGET})` };
  return { ok: true };
}

export function generateRunnerTrack(plan: GamePlan, seedText: string): RunnerTrack {
  const physics = RUNNER_PHYSICS[plan.difficulty];
  const rules = ROW_SPACING[plan.difficulty];
  let state = hashString(`runner3d:${seedText}`) || 1;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length) % items.length];

  let distance = runnerDistance(plan);
  while (framesToCover(physics, distance) > RUNNER_FRAME_BUDGET && distance > RUNNER_MIN_DISTANCE) distance -= 10;
  const gap = Math.max(minRowGap(physics), rules.min);
  const rows: RunnerRow[] = [];
  let z = -RUNNER_START_CLEAR - Math.floor(rand() * 4);
  const lastZ = -(distance - RUNNER_END_CLEAR);
  while (z >= lastZ) {
    const count = rand() < rules.doubleChance ? physics.laneCount - 1 : 1;
    const lanes = Array.from({ length: physics.laneCount }, (_, i) => i).sort(() => rand() - 0.5).slice(0, count).sort();
    const obstacles = lanes.map((lane) => ({ lane, kind: pick(rules.kinds), z }));
    rows.push({ z, obstacles });
    z -= gap + Math.floor(rand() * (rules.extra + 1));
  }

  // Coins: short lines of three in a free lane between rows.
  const coins: RunnerCoin[] = [];
  const requestedCoins = plan.collectibleCount;
  for (let i = 0; i < rows.length && coins.length < requestedCoins; i += 1) {
    const row = rows[i];
    const nextZ = i + 1 < rows.length ? rows[i + 1].z : lastZ;
    const free = Array.from({ length: physics.laneCount }, (_, l) => l).filter((l) => !row.obstacles.some((o) => o.lane === l));
    const lane = pick(free);
    for (let k = 0; k < 3 && coins.length < requestedCoins; k += 1) {
      const coinZ = Math.round((row.z - 4 - k * 2.2) * 100) / 100;
      if (coinZ - nextZ < 3) break;
      coins.push({ lane, z: coinZ, y: 0.9 });
    }
  }

  const track: RunnerTrack = { genre: 'runner3d', physics, rows, coins, distance, estimatedFrames: framesToCover(physics, distance), requestedCoins };
  const check = validateRunnerTrack(track);
  if (!check.ok) throw new Error(`Runner track failed validation: ${check.reason}`);
  return track;
}

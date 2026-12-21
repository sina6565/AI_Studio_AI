/**
 * Ten-second neon runner (GAME world demo). Pure, seeded simulation so it is
 * deterministic and unit-tested; MiniRunner.tsx only draws it.
 */
export const RUN_SECONDS = 10;
export const GROUND = 0.78; // y of the floor, 0 (top) … 1 (bottom)
const GRAVITY = 3.4;
const JUMP_V = -1.55;
const SPEED = 0.42; // screen widths per second

export interface Thing { x: number; y: number; kind: 'coin' | 'shard'; hit?: boolean }
export interface RunState { t: number; y: number; vy: number; score: number; over: boolean; crashed: boolean; things: Thing[]; seed: number; spawnIn: number }

export function rng(seed: number): [number, number] {
  const s = (seed * 1664525 + 1013904223) % 4294967296;
  return [s / 4294967296, s];
}

export function newRun(seed = 7): RunState {
  return { t: 0, y: GROUND, vy: 0, score: 0, over: false, crashed: false, things: [], seed, spawnIn: 0.6 };
}

export const onGround = (s: RunState): boolean => s.y >= GROUND - 1e-6;

export function jump(s: RunState): RunState {
  return onGround(s) && !s.over ? { ...s, vy: JUMP_V } : s;
}

/** Advance the run by `dt` seconds. Player sits at x = 0.2. */
export function step(s: RunState, dt: number): RunState {
  if (s.over) return s;
  let { y, vy, score, seed, spawnIn } = s;
  vy += GRAVITY * dt;
  y = Math.min(GROUND, y + vy * dt);
  if (y >= GROUND) vy = 0;
  const things = s.things.map((th) => ({ ...th, x: th.x - SPEED * dt })).filter((th) => th.x > -0.1);
  spawnIn -= dt;
  if (spawnIn <= 0) {
    let r: number;
    [r, seed] = rng(seed);
    const kind: Thing['kind'] = r < 0.55 ? 'coin' : 'shard';
    let r2: number;
    [r2, seed] = rng(seed);
    things.push({ x: 1.08, y: kind === 'coin' ? GROUND - 0.12 - r2 * 0.28 : GROUND - 0.04, kind });
    [r, seed] = rng(seed);
    spawnIn = 0.55 + r * 0.55;
  }
  let crashed = false;
  for (const th of things) {
    if (th.hit) continue;
    const near = Math.abs(th.x - 0.2) < 0.04 && Math.abs(th.y - (y - 0.04)) < 0.08;
    if (!near) continue;
    th.hit = true;
    if (th.kind === 'coin') score += 10;
    else crashed = true;
  }
  const t = s.t + dt;
  return { t, y, vy, score, seed, spawnIn, things, crashed, over: crashed || t >= RUN_SECONDS };
}

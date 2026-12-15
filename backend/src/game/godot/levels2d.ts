/**
 * Seeded procedural layouts for the 2D genres, generated and validated by SINA
 * before any Godot node is created.
 *
 * Side-view genres (platformer2d, runner2d): the level is a row of platforms
 * (pillars) with gaps, hazards, collectibles and a goal flag. Every new
 * platform is accepted only if a frame-by-frame simulation of the character
 * (same fixed physics and the same autopilot rules as the vetted GDScript
 * `player_side_2d.gd` / `side_game_2d.gd`) can get onto it without touching a
 * hazard, without a corner or edge landing, and with timing slack on both sides
 * (the autopilot's jump trigger is shifted earlier and later and every variant
 * must still pass). The Godot headless self-test then replays the level with
 * the real engine physics.
 *
 * Top-down shooter: a walled arena with obstacles and enemy spawn points; every
 * spawn point must be reachable from the player on the same navigation grid the
 * vetted `shooter_game_2d.gd` uses, and the wave plan must fit the self-test
 * frame budget.
 */
import { GamePlan, hashString } from './gamePlan';

export type Difficulty = GamePlan['difficulty'];

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

export interface SidePhysics {
  runSpeed: number;
  jumpVelocity: number;
  gravity: number;
  bodyW: number;
  bodyH: number;
  /** Autopilot: jump when the platform edge is this close to the character's front (px). */
  edgeLookahead: number;
  /** Autopilot: jump when a hazard starts this close in front (px). */
  hazardLookahead: number;
}

/** Fixed physics presets. The model never chooses physics numbers, so it cannot make a level impossible. */
export const SIDE_PHYSICS: Record<Difficulty, SidePhysics> = {
  easy: { runSpeed: 270, jumpVelocity: 640, gravity: 1500, bodyW: 36, bodyH: 48, edgeLookahead: 14, hazardLookahead: 60 },
  normal: { runSpeed: 300, jumpVelocity: 620, gravity: 1500, bodyW: 36, bodyH: 48, edgeLookahead: 14, hazardLookahead: 64 },
  hard: { runSpeed: 330, jumpVelocity: 620, gravity: 1550, bodyW: 36, bodyH: 48, edgeLookahead: 14, hazardLookahead: 70 },
};

/** Vetted presets scaled by the plan's edit steps (+8 % run speed and +5 % jump impulse per step). */
export function sidePhysicsFor(plan: Pick<GamePlan, 'difficulty'> & Partial<Pick<GamePlan, 'speedStep' | 'jumpStep'>>): SidePhysics {
  const base = SIDE_PHYSICS[plan.difficulty];
  const speed = plan.speedStep ?? 0;
  const jump = plan.jumpStep ?? 0;
  if (!speed && !jump) return base;
  return { ...base, runSpeed: Math.round(base.runSpeed * (1 + 0.08 * speed)), jumpVelocity: Math.round(base.jumpVelocity * (1 + 0.05 * jump)) };
}

export const FPS = 60;
/** Frames the headless self-test may use (engine.run_headless allows up to 3600 at 60 fps). */
export const SELF_TEST_FRAME_BUDGET = 3300;
export const ITEM_RADIUS = 14;
/** Hazards hurt only inside their drawn rectangle shrunk by this inset (left/right, top). */
export const HAZARD_INSET = { x: 4, top: 6 };
const LAND_MIN_OVERLAP = 10;
const CORNER_MARGIN = 4;
const HAZARD_MARGIN = 3;
const TIMING_SHIFTS = [-4, 0, 4];

export interface SideHazard extends Rect { style: 'spikes' | 'block' }

export interface SideLevel {
  genre: 'platformer2d' | 'runner2d';
  physics: SidePhysics;
  platforms: Rect[];
  hazards: SideHazard[];
  items: Point[];
  goal: Rect;
  /** Character centre at spawn. */
  spawn: Point;
  worldBottom: number;
  fallLimit: number;
  startX: number;
  finishX: number;
  /** Frames the reference run took (autopilot, no timing shift). */
  referenceFrames: number;
  /** Requested vs placed collectibles (fewer when the level has no room). */
  requestedItems: number;
}

export interface SimResult {
  ok: boolean;
  reason?: string;
  frames: number;
  collected: number;
  /** Per platform: x range the character's box covered while standing on it. */
  walked: Array<{ min: number; max: number } | null>;
  landedOn: Set<number>;
}

export function hazardCollisionRect(h: Rect): Rect {
  return { x: h.x + HAZARD_INSET.x, y: h.y + HAZARD_INSET.top, w: Math.max(4, h.w - 2 * HAZARD_INSET.x), h: Math.max(4, h.h - HAZARD_INSET.top) };
}

function overlap1d(a0: number, a1: number, b0: number, b1: number): number {
  return Math.min(a1, b1) - Math.max(a0, b0);
}

function rectsOverlap(a: Rect, b: Rect, grow = 0): boolean {
  return overlap1d(a.x - grow, a.x + a.w + grow, b.x, b.x + b.w) > 0 && overlap1d(a.y - grow, a.y + a.h + grow, b.y, b.y + b.h) > 0;
}

function circleHitsRect(c: Point, r: number, b: Rect): boolean {
  const nx = Math.max(b.x, Math.min(c.x, b.x + b.w));
  const ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 < r * r;
}

/**
 * Frame-by-frame replay of the vetted side-view character driven by the
 * vetted autopilot. Mirrors player_side_2d.gd (gravity only in the air, jump
 * impulse only from the floor, constant run speed) and side_game_2d.gd (jump
 * when the supporting platform's edge or a hazard is within the lookahead).
 */
export function simulateSide(level: Pick<SideLevel, 'physics' | 'platforms' | 'hazards' | 'items' | 'goal' | 'spawn' | 'fallLimit'>,
  options: { shift?: number; maxFrames?: number; requireAllItems?: boolean } = {}): SimResult {
  const ph = level.physics;
  const dt = 1 / FPS;
  const shift = options.shift ?? 0;
  const maxFrames = options.maxFrames ?? SELF_TEST_FRAME_BUDGET;
  const edgeL = ph.edgeLookahead + shift;
  const hazL = ph.hazardLookahead + shift;
  let x = level.spawn.x - ph.bodyW / 2; // box left
  let y = level.spawn.y + ph.bodyH / 2; // box bottom (feet)
  let vy = 0;
  let onFloor = false;
  const taken = new Set<number>();
  const walked: SimResult['walked'] = level.platforms.map(() => null);
  const landedOn = new Set<number>();
  const hazardRects = level.hazards.map(hazardCollisionRect);
  const result = (ok: boolean, frames: number, reason?: string): SimResult => ({ ok, reason, frames, collected: taken.size, walked, landedOn });

  for (let frame = 1; frame <= maxFrames; frame += 1) {
    // Autopilot decision from the state after the previous physics step.
    let jump = false;
    if (onFloor) {
      const left = x;
      const front = x + ph.bodyW;
      let support: Rect | null = null;
      let supportIndex = -1;
      level.platforms.forEach((p, i) => {
        if (p.x < front && p.x + p.w > left && Math.abs(p.y - y) < 3) { support = p; supportIndex = i; }
      });
      if (support) {
        const s = support as Rect;
        const prev = walked[supportIndex];
        walked[supportIndex] = { min: Math.min(prev?.min ?? left, left), max: Math.max(prev?.max ?? front, front) };
        const further = level.platforms.some((p) => p.x >= s.x + s.w - 1);
        if (further && s.x + s.w - front <= edgeL) jump = true;
      }
      for (const h of level.hazards) {
        const d = h.x - front;
        if (d >= -2 && d <= hazL) jump = true;
      }
    }
    // Character physics.
    if (!onFloor) vy += ph.gravity * dt;
    else if (jump) vy = -ph.jumpVelocity;
    else vy = 0;
    const nx = x + ph.runSpeed * dt;
    const ny = y + vy * dt;
    let landed = false;
    const airborne = !onFloor || vy < 0;
    for (let i = 0; i < level.platforms.length; i += 1) {
      const p = level.platforms[i];
      const ov = overlap1d(nx, nx + ph.bodyW, p.x, p.x + p.w);
      if (ov <= 0) continue;
      if (airborne && vy >= 0 && y <= p.y + 0.01 && ny >= p.y) {
        if (ov < LAND_MIN_OVERLAP) return result(false, frame, `edge landing on platform ${i} (${ov.toFixed(1)} px)`);
        landed = true;
        landedOn.add(i);
        continue;
      }
      if (ny > p.y + 0.5 && ny - ph.bodyH < p.y + p.h) return result(false, frame, `hit the side of platform ${i}`);
    }
    x = nx;
    if (landed) {
      const top = Math.min(...level.platforms.filter((p) => overlap1d(x, x + ph.bodyW, p.x, p.x + p.w) > 0 && y <= p.y + 0.01 && ny >= p.y).map((p) => p.y));
      y = top;
      vy = 0;
      onFloor = true;
    } else {
      y = ny;
      if (onFloor && vy === 0) {
        onFloor = level.platforms.some((p) => overlap1d(x, x + ph.bodyW, p.x, p.x + p.w) > 0 && Math.abs(p.y - y) < 0.5);
      } else {
        onFloor = false;
      }
    }
    const box: Rect = { x, y: y - ph.bodyH, w: ph.bodyW, h: ph.bodyH };
    if (!onFloor) {
      for (let i = 0; i < level.platforms.length; i += 1) {
        const p = level.platforms[i];
        const actual = overlap1d(x, x + ph.bodyW, p.x, p.x + p.w);
        const near = overlap1d(x - CORNER_MARGIN, x + ph.bodyW + CORNER_MARGIN, p.x, p.x + p.w);
        if (actual <= 0 && near > 0 && y > p.y - 2 && y - ph.bodyH < p.y + p.h) return result(false, frame, `passes too close to the corner of platform ${i}`);
      }
    }
    for (let i = 0; i < hazardRects.length; i += 1) {
      if (rectsOverlap(box, hazardRects[i])) return result(false, frame, `touches hazard ${i}`);
      if (rectsOverlap(box, hazardRects[i], HAZARD_MARGIN)) return result(false, frame, `passes too close to hazard ${i}`);
    }
    level.items.forEach((item, i) => { if (!taken.has(i) && circleHitsRect(item, ITEM_RADIUS, box)) taken.add(i); });
    if (rectsOverlap(box, level.goal)) {
      if (options.requireAllItems && taken.size < level.items.length) return result(false, frame, `reached the goal with ${taken.size}/${level.items.length} items`);
      return result(true, frame);
    }
    if (y > level.fallLimit) return result(false, frame, 'fell into a gap');
  }
  return result(false, maxFrames, 'did not reach the goal within the frame budget');
}

/** Every timing variant must pass. */
export function validateSide(level: Pick<SideLevel, 'physics' | 'platforms' | 'hazards' | 'items' | 'goal' | 'spawn' | 'fallLimit'>, requireAllItems: boolean): SimResult {
  let reference: SimResult | null = null;
  for (const shift of TIMING_SHIFTS) {
    const run = simulateSide(level, { shift, requireAllItems });
    if (!run.ok) return { ...run, reason: `${run.reason} (jump timing ${shift >= 0 ? '+' : ''}${shift} px)` };
    if (shift === 0) reference = run;
  }
  return reference!;
}

function rng(seedText: string): () => number {
  let state = hashString(seedText) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const r1 = (v: number): number => Math.round(v);

interface SideTuning { gap: [number, number]; up: number; down: number; width: [number, number]; hazardChance: number; hazardW: [number, number]; hazardH: [number, number] }

const PLATFORMER_TUNING: Record<Difficulty, SideTuning> = {
  easy: { gap: [60, 110], up: 50, down: 90, width: [260, 420], hazardChance: 0.2, hazardW: [32, 48], hazardH: [24, 28] },
  normal: { gap: [80, 140], up: 70, down: 120, width: [220, 380], hazardChance: 0.35, hazardW: [32, 64], hazardH: [24, 32] },
  hard: { gap: [100, 165], up: 85, down: 140, width: [190, 330], hazardChance: 0.5, hazardW: [48, 80], hazardH: [28, 36] },
};

const RUNNER_TUNING: Record<Difficulty, SideTuning> = {
  easy: { gap: [60, 100], up: 0, down: 0, width: [700, 1200], hazardChance: 0.25, hazardW: [30, 44], hazardH: [28, 44] },
  normal: { gap: [70, 130], up: 0, down: 0, width: [600, 1100], hazardChance: 0.35, hazardW: [30, 52], hazardH: [30, 56] },
  hard: { gap: [90, 150], up: 0, down: 0, width: [520, 950], hazardChance: 0.45, hazardW: [34, 60], hazardH: [34, 64] },
};

const WORLD_BOTTOM = 760;
const START_TOP = 520;
const RUNNER_TOP = 560;
const PX_PER_METER = 50;

function pillar(x: number, top: number, w: number): Rect {
  return { x: r1(x), y: r1(top), w: r1(w), h: WORLD_BOTTOM - r1(top) };
}

/** Hazards on a platform, spaced so the character lands between them with room to react. */
function placeHazards(p: Rect, t: SideTuning, ph: SidePhysics, rand: () => number, count: number, style: SideHazard['style']): SideHazard[] {
  const out: SideHazard[] = [];
  const airDistance = (2 * ph.jumpVelocity / ph.gravity) * ph.runSpeed;
  let cursor = p.x + 220;
  for (let k = 0; k < count; k += 1) {
    const w = r1(lerp(t.hazardW[0], t.hazardW[1], rand()) / 4) * 4;
    const h = r1(lerp(t.hazardH[0], t.hazardH[1], rand()));
    const x = cursor + rand() * 80;
    if (x + w > p.x + p.w - 240) break;
    out.push({ x: r1(x), y: p.y - h, w, h, style });
    cursor = x + w + airDistance + 140;
  }
  return out;
}

export function sideWorld(level: SideLevel): { cameraLimits: { left: number; right: number; bottom: number } } {
  const right = Math.max(...level.platforms.map((p) => p.x + p.w));
  return { cameraLimits: { left: r1(level.platforms[0].x), right: r1(right), bottom: WORLD_BOTTOM } };
}

/**
 * Generate a side-view level (platformer2d or runner2d) from a seed. Throws when
 * no valid level can be produced (the build then fails honestly).
 */
export function generateSideLevel(plan: GamePlan, seedText: string): SideLevel {
  const genre = plan.genre === 'runner2d' ? 'runner2d' : 'platformer2d';
  const ph = sidePhysicsFor(plan);
  let lastError = '';
  let length = plan.levelLength;
  for (let salt = 0; salt < 8; salt += 1) {
    const sized = { ...plan, levelLength: length };
    try {
      return genre === 'runner2d' ? buildRunner(sized, ph, `${seedText}#${salt}`) : buildPlatformer(sized, ph, `${seedText}#${salt}`);
    } catch (error) {
      lastError = (error as Error).message;
      // Too long for the self-test frame budget: shorten the level and try again.
      if (lastError.includes('self-test budget')) length = Math.max(6, Math.floor(length * 0.8));
    }
  }
  throw new Error(`Could not generate a valid ${genre} level: ${lastError}`);
}

function candidateCheck(platforms: Rect[], hazards: SideHazard[], spawn: Point, ph: SidePhysics, target: Rect): SimResult {
  const goal: Rect = { x: target.x + target.w - 40, y: target.y - 160, w: 20, h: 160 };
  return validateSide({ physics: ph, platforms, hazards, items: [], goal, spawn, fallLimit: WORLD_BOTTOM + 240 }, false);
}

function buildPlatformer(plan: GamePlan, ph: SidePhysics, seedText: string): SideLevel {
  const rand = rng(seedText);
  const t = { ...PLATFORMER_TUNING[plan.difficulty], ...(plan.hazards === false ? { hazardChance: 0 } : {}) };
  const count = Math.max(6, Math.min(30, plan.levelLength));
  const platforms: Rect[] = [pillar(0, START_TOP, 520)];
  const hazards: SideHazard[] = [];
  const spawn: Point = { x: 80, y: START_TOP - ph.bodyH / 2 - 1 };
  for (let i = 1; i < count; i += 1) {
    const prev = platforms[platforms.length - 1];
    const last = i === count - 1;
    let accepted = false;
    for (let attempt = 0; attempt < 14 && !accepted; attempt += 1) {
      const ease = attempt / 14;
      const gap = lerp(t.gap[0], t.gap[1], rand()) * (1 - ease * 0.55);
      const goingUp = rand() < 0.45;
      const dh = (goingUp ? -lerp(8, t.up, rand()) : lerp(8, t.down, rand())) * (1 - ease);
      const top = Math.max(300, Math.min(620, prev.y + dh));
      const withHazard = !last && i > 1 && rand() < t.hazardChance;
      const width = last ? 560 : lerp(t.width[0], t.width[1], rand()) + (withHazard ? 260 : 0);
      const candidate = pillar(prev.x + prev.w + gap, top, width);
      const candidateHazards = withHazard && attempt < 10 ? placeHazards(candidate, t, ph, rand, 1, 'spikes') : [];
      const check = candidateCheck([...platforms, candidate], [...hazards, ...candidateHazards], spawn, ph, candidate);
      if (check.ok) {
        platforms.push(candidate);
        hazards.push(...candidateHazards);
        accepted = true;
      }
    }
    if (!accepted) throw new Error(`no reachable platform ${i}`);
  }
  const lastP = platforms[platforms.length - 1];
  const goal: Rect = { x: lastP.x + lastP.w - 120, y: lastP.y - 160, w: 24, h: 160 };
  return finishSideLevel(plan, ph, 'platformer2d', platforms, hazards, spawn, goal, platforms[0].x, goal.x);
}

function buildRunner(plan: GamePlan, ph: SidePhysics, seedText: string): SideLevel {
  const rand = rng(seedText);
  const t = { ...RUNNER_TUNING[plan.difficulty], ...(plan.hazards === false ? { hazardChance: 0 } : {}) };
  const spawn: Point = { x: 80, y: RUNNER_TOP - ph.bodyH / 2 - 1 };
  const startX = spawn.x;
  const distancePx = Math.min(12000, plan.levelLength * 10 * PX_PER_METER);
  const finishX = startX + distancePx;
  const platforms: Rect[] = [pillar(-200, RUNNER_TOP, 1000)];
  const hazards: SideHazard[] = [];
  while (platforms[platforms.length - 1].x + platforms[platforms.length - 1].w < finishX + 400) {
    const prev = platforms[platforms.length - 1];
    let accepted = false;
    for (let attempt = 0; attempt < 14 && !accepted; attempt += 1) {
      const ease = attempt / 14;
      const gap = lerp(t.gap[0], t.gap[1], rand()) * (1 - ease * 0.5);
      let width = lerp(t.width[0], t.width[1], rand());
      const reachesFinish = prev.x + prev.w + gap + width >= finishX + 400;
      if (reachesFinish) width = finishX + 600 - (prev.x + prev.w + gap);
      const candidate = pillar(prev.x + prev.w + gap, RUNNER_TOP, width);
      const nHaz = attempt < 10 ? Math.floor(rand() * 3 * t.hazardChance * 2) : 0;
      const candidateHazards = placeHazards(candidate, t, ph, rand, Math.min(3, nHaz), rand() < 0.5 ? 'block' : 'spikes')
        .filter((h) => h.x + h.w < finishX - 200);
      const check = candidateCheck([...platforms, candidate], [...hazards, ...candidateHazards], spawn, ph, candidate);
      if (check.ok) {
        platforms.push(candidate);
        hazards.push(...candidateHazards);
        accepted = true;
      }
    }
    if (!accepted) throw new Error(`no reachable ground segment after x=${Math.round(prev.x + prev.w)}`);
    if (platforms.length > 60) throw new Error('runner level too long');
  }
  const finishGround = platforms.find((p) => p.x <= finishX && p.x + p.w >= finishX + 40);
  if (!finishGround) throw new Error('finish line is over a gap');
  const goal: Rect = { x: r1(finishX), y: RUNNER_TOP - 160, w: 24, h: 160 };
  return finishSideLevel(plan, ph, 'runner2d', platforms, hazards, spawn, goal, startX, goal.x);
}

/** Place collectibles where the reference run walks, then validate the whole level once more. */
function finishSideLevel(plan: GamePlan, ph: SidePhysics, genre: SideLevel['genre'], platforms: Rect[], hazards: SideHazard[],
  spawn: Point, goal: Rect, startX: number, finishX: number): SideLevel {
  const fallLimit = WORLD_BOTTOM + 240;
  const base = validateSide({ physics: ph, platforms, hazards, items: [], goal, spawn, fallLimit }, false);
  if (!base.ok) throw new Error(base.reason || 'level is not completable');
  // Slots: every 70 px along walked stretches, away from hazards and the spawn.
  const slots: Point[] = [];
  base.walked.forEach((range, i) => {
    if (!range) return;
    const p = platforms[i];
    for (let x = range.min + 40; x <= range.max - 40; x += 70) {
      if (Math.abs(x - spawn.x) < 80) continue;
      if (hazards.some((h) => x > h.x - 70 && x < h.x + h.w + 70)) continue;
      if (x > goal.x - 60) continue;
      slots.push({ x: r1(x), y: p.y - 26 });
    }
  });
  const want = Math.min(plan.collectibleCount, slots.length);
  const items: Point[] = [];
  for (let k = 0; k < want; k += 1) items.push(slots[Math.floor(((k + 0.5) * slots.length) / want)]);
  const level: SideLevel = {
    genre, physics: ph, platforms, hazards, items, goal, spawn, worldBottom: WORLD_BOTTOM, fallLimit,
    startX, finishX, referenceFrames: 0, requestedItems: plan.collectibleCount,
  };
  const final = validateSide(level, true);
  if (!final.ok) throw new Error(final.reason || 'level is not completable with all items');
  if (final.frames > SELF_TEST_FRAME_BUDGET - 300) throw new Error(`level needs ${final.frames} frames, over the self-test budget`);
  level.referenceFrames = final.frames;
  return level;
}

export const RUNNER_PX_PER_METER = PX_PER_METER;

// ---------------------------------------------------------------------------
// Top-down shooter arena
// ---------------------------------------------------------------------------

export interface ShooterTuning {
  moveSpeed: number;
  enemySpeed: number;
  enemyHp: number;
  enemyRadius: number;
  firstWave: number;
  waveGrowth: number;
  spawnInterval: number;
  fireInterval: number;
  bulletSpeed: number;
  playerHealth: number;
}

export const SHOOTER_TUNING: Record<Difficulty, ShooterTuning> = {
  easy: { moveSpeed: 250, enemySpeed: 80, enemyHp: 2, enemyRadius: 16, firstWave: 3, waveGrowth: 2, spawnInterval: 0.9, fireInterval: 0.2, bulletSpeed: 720, playerHealth: 8 },
  normal: { moveSpeed: 260, enemySpeed: 100, enemyHp: 2, enemyRadius: 16, firstWave: 4, waveGrowth: 2, spawnInterval: 0.8, fireInterval: 0.2, bulletSpeed: 720, playerHealth: 6 },
  hard: { moveSpeed: 280, enemySpeed: 120, enemyHp: 3, enemyRadius: 16, firstWave: 5, waveGrowth: 3, spawnInterval: 0.8, fireInterval: 0.16, bulletSpeed: 760, playerHealth: 5 },
};

/** Vetted shooter preset scaled by the plan's edit steps (speed: +8 % player and enemy speed per step; enemies: ±1 per wave). */
export function shooterTuningFor(plan: Pick<GamePlan, 'difficulty'> & Partial<Pick<GamePlan, 'speedStep' | 'enemyStep'>>): ShooterTuning {
  const base = SHOOTER_TUNING[plan.difficulty];
  const speed = plan.speedStep ?? 0;
  const enemies = plan.enemyStep ?? 0;
  if (!speed && !enemies) return base;
  return {
    ...base,
    moveSpeed: Math.round(base.moveSpeed * (1 + 0.08 * speed)),
    enemySpeed: Math.round(base.enemySpeed * (1 + 0.08 * speed)),
    firstWave: Math.max(1, base.firstWave + enemies),
    waveGrowth: Math.max(1, base.waveGrowth + (enemies > 1 ? 1 : enemies < -1 ? -1 : 0)),
  };
}

export interface ShooterArena {
  arena: Rect;
  wallThickness: number;
  obstacles: Rect[];
  spawns: Point[];
  playerSpawn: Point;
  playerRadius: number;
  cell: number;
  waves: number;
  tuning: ShooterTuning;
  /** Estimated self-test frames (spawning + clearing every wave). */
  estimatedFrames: number;
}

export const SHOOTER_ARENA: Rect = { x: 20, y: 84, w: 1240, h: 616 };
const SHOOTER_CELL = 20;

/** Navigation grid exactly as shooter_game_2d.gd builds it: a cell is blocked when its centre is inside an obstacle grown by the enemy radius. */
export function shooterGrid(arena: Rect, solids: Rect[], cell: number, enemyRadius: number): { cols: number; rows: number; blocked: Uint8Array } {
  const cols = Math.ceil(arena.w / cell);
  const rows = Math.ceil(arena.h / cell);
  const blocked = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      const cx = arena.x + (gx + 0.5) * cell;
      const cy = arena.y + (gy + 0.5) * cell;
      if (solids.some((r) => cx >= r.x - enemyRadius && cx < r.x + r.w + enemyRadius && cy >= r.y - enemyRadius && cy < r.y + r.h + enemyRadius)) blocked[gy * cols + gx] = 1;
    }
  }
  return { cols, rows, blocked };
}

export function validateShooterArena(a: ShooterArena): { ok: boolean; reason?: string; reachable: number } {
  const solids = [...shooterWalls(a), ...a.obstacles];
  const { cols, rows, blocked } = shooterGrid(a.arena, solids, a.cell, a.tuning.enemyRadius);
  const cellOf = (p: Point): number => Math.min(rows - 1, Math.max(0, Math.floor((p.y - a.arena.y) / a.cell))) * cols
    + Math.min(cols - 1, Math.max(0, Math.floor((p.x - a.arena.x) / a.cell)));
  const start = cellOf(a.playerSpawn);
  if (blocked[start]) return { ok: false, reason: 'player spawn is inside an obstacle', reachable: 0 };
  const dist = new Int32Array(cols * rows).fill(-1);
  dist[start] = 0;
  const queue = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const k = ny * cols + nx;
      if (blocked[k] || dist[k] !== -1) continue;
      dist[k] = dist[cur] + 1;
      queue.push(k);
    }
  }
  for (let i = 0; i < a.spawns.length; i += 1) {
    const k = cellOf(a.spawns[i]);
    if (blocked[k]) return { ok: false, reason: `spawn ${i} is inside an obstacle`, reachable: queue.length };
    if (dist[k] < 0) return { ok: false, reason: `spawn ${i} cannot reach the player`, reachable: queue.length };
    if (Math.hypot(a.spawns[i].x - a.playerSpawn.x, a.spawns[i].y - a.playerSpawn.y) < 300) return { ok: false, reason: `spawn ${i} is too close to the player`, reachable: queue.length };
  }
  const free = blocked.reduce((n, b) => n + (b ? 0 : 1), 0);
  if (queue.length < free * 0.9) return { ok: false, reason: 'obstacles wall off part of the arena', reachable: queue.length };
  if (a.estimatedFrames > SELF_TEST_FRAME_BUDGET) return { ok: false, reason: `waves need about ${a.estimatedFrames} frames, over the self-test budget`, reachable: queue.length };
  return { ok: true, reachable: queue.length };
}

export function shooterWalls(a: Pick<ShooterArena, 'arena' | 'wallThickness'>): Rect[] {
  const { arena: r, wallThickness: t } = a;
  return [
    { x: r.x - t, y: r.y - t, w: r.w + 2 * t, h: t },
    { x: r.x - t, y: r.y + r.h, w: r.w + 2 * t, h: t },
    { x: r.x - t, y: r.y, w: t, h: r.h },
    { x: r.x + r.w, y: r.y, w: t, h: r.h },
  ];
}

function shooterFrames(tuning: ShooterTuning, waves: number): number {
  let seconds = 0;
  for (let w = 0; w < waves; w += 1) {
    const n = tuning.firstWave + tuning.waveGrowth * w;
    seconds += 0.3 + n * tuning.spawnInterval + 3.0 + 1.5; // spawn all, last enemy walks in and dies, pause
  }
  return Math.ceil(seconds * FPS);
}

export function generateShooterArena(plan: GamePlan, seedText: string): ShooterArena {
  const base = shooterTuningFor(plan);
  let waves = plan.waves;
  while (waves > 1 && shooterFrames(base, waves) > SELF_TEST_FRAME_BUDGET) waves -= 1;
  const playerSpawn: Point = { x: SHOOTER_ARENA.x + SHOOTER_ARENA.w / 2, y: SHOOTER_ARENA.y + SHOOTER_ARENA.h / 2 };
  const A = SHOOTER_ARENA;
  const spawns: Point[] = [
    { x: A.x + 50, y: A.y + 50 }, { x: A.x + A.w - 50, y: A.y + 50 }, { x: A.x + 50, y: A.y + A.h - 50 },
    { x: A.x + A.w - 50, y: A.y + A.h - 50 }, { x: A.x + 40, y: A.y + A.h / 2 }, { x: A.x + A.w - 40, y: A.y + A.h / 2 },
  ];
  let lastReason = '';
  for (let salt = 0; salt < 12; salt += 1) {
    const rand = rng(`${seedText}#arena${salt}`);
    const obstacles: Rect[] = [];
    const want = Math.min(10, Math.max(0, plan.obstacleCount)) - Math.floor(salt / 3);
    let guard = 0;
    while (obstacles.length < want && guard < 400) {
      guard += 1;
      const w = r1(lerp(50, 150, rand()));
      const h = r1(lerp(40, 120, rand()));
      const o: Rect = { x: r1(lerp(A.x + 90, A.x + A.w - 90 - w, rand())), y: r1(lerp(A.y + 80, A.y + A.h - 80 - h, rand())), w, h };
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      if (Math.hypot(cx - playerSpawn.x, cy - playerSpawn.y) < 170 + Math.max(w, h) / 2) continue;
      if (spawns.some((s) => rectsOverlap(o, { x: s.x - 1, y: s.y - 1, w: 2, h: 2 }, 90))) continue;
      if (obstacles.some((other) => rectsOverlap(o, other, 70))) continue;
      obstacles.push(o);
    }
    const arena: ShooterArena = {
      arena: A, wallThickness: 20, obstacles, spawns, playerSpawn, playerRadius: 20, cell: SHOOTER_CELL, waves, tuning: base,
      estimatedFrames: shooterFrames(base, waves),
    };
    const check = validateShooterArena(arena);
    if (check.ok) return arena;
    lastReason = check.reason || 'invalid';
  }
  throw new Error(`Could not generate a valid shooter arena: ${lastReason}`);
}

/**
 * SINA room design gates for generated 3D game rooms (arena3d today).
 *
 * The rules here are an automated port of the room-design doctrine of the
 * open agent skill "build-3d-game-rooms" v0.3.3 by tabutyn
 * (https://github.com/tabutyn/build-3d-game-rooms, MIT License, Copyright (c)
 * 2026 tabutyn — full notice in docs/third_party/build-3d-game-rooms-LICENSE.md).
 * That skill is a human-reviewed Blender pipeline (Function → Form → Runtime
 * gates, evidence package, explicit approvals). SINA builds rooms from one
 * prompt with no human in the loop, so each doctrine rule that can be decided
 * from the layout data is turned into a machine check that runs before Godot
 * starts, and a layout that fails is repaired (obstacles moved or dropped) or
 * rejected with LAYOUT_INVALID. Rules that need renders or a reviewer (ceiling
 * views, BVH on imported meshes, wall elevations) are not claimed.
 *
 * Doctrine → SINA check (family "gameplay-room"):
 *  - Reserve the hero / player movement envelope before dressing   → spawnReserve
 *  - Exterior boundaries have thickness and overlap, no leaks       → containment
 *  - Collision + navigation are Function contracts; test routes     → reachability (grid flood fill, player radius)
 *  - Circulation clearance; no snag pockets                          → clearWidth (gaps are 0 = sealed, or >= clear width)
 *  - No silhouette noise behind pickups / targets                    → pickupClearance
 *  - Gameplay-camera readability (runtime camera is authoritative)   → cameraReadability (follow-camera ray to each pickup)
 *  - Props touch their support (0-5 mm), never float                 → support (pickups hover by design: recorded exception)
 *  - Declare symmetry before composition; sparse offset radial sets  → decor ring = two lower-order families offset one sector
 *  - "What is the strangest element?" at every gate                  → strangestElement (the weakest measured check)
 *
 * Asset step: the skill generates props with Meshy (paid). SINA never calls
 * Meshy: rooms use procedural CSG shells/obstacles and SINA's CC0 model
 * library (pro_model_3d slots); a free image-to-3D path (the sina-3d HF Space)
 * can supply props later through the same slots.
 */
import type { GamePlan } from './gamePlan';

/** FNV-1a, identical to gamePlan.hashString (kept local so gamePlan can import this module without a cycle). */
function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export type Vec3 = [number, number, number];
export interface RoomBox { pos: Vec3; size: Vec3 }

export interface RoomRules {
  /** Player collision radius (capsule, metres). */
  playerRadius: number;
  /** Radius around the spawn kept free of obstacles (movement envelope incl. stopping distance). */
  spawnReserve: number;
  /** Narrowest allowed passage; a gap between two solids is either 0 (sealed) or at least this. */
  clearWidth: number;
  /** Free radius around each pickup (no solid closer than this to the pickup centre in plan). */
  pickupClearance: number;
  /** Follow camera offset from the player (matches follow_camera_3d in the arena scenes). */
  cameraOffset: Vec3;
  /** Wall thickness and corner overlap. */
  wallThickness: number;
  wallHeight: number;
  /** Max floor contact error for floor props, metres (doctrine: 0-5 mm). */
  supportTolerance: number;
  /** Grid cell for the navigation flood fill, metres. */
  navCell: number;
}

export const GAMEPLAY_ROOM_RULES: RoomRules = {
  playerRadius: 0.4,
  spawnReserve: 4,
  clearWidth: 1.6,
  pickupClearance: 1.2,
  cameraOffset: [0, 8, 10],
  wallThickness: 1,
  wallHeight: 2,
  supportTolerance: 0.005,
  navCell: 0.25,
};

export interface RoomShellWall { name: string; pos: Vec3; size: Vec3 }

/** Sealed shell: four thick walls whose ends overlap at every corner (no corner notch to the outside). */
export function arenaShell(arenaSize: number, rules: RoomRules = GAMEPLAY_ROOM_RULES): RoomShellWall[] {
  const A = arenaSize;
  const t = rules.wallThickness;
  const h = rules.wallHeight;
  const y = h / 2;
  return [
    { name: 'WallNorth', pos: [0, y, -A / 2], size: [A + t, h, t] },
    { name: 'WallSouth', pos: [0, y, A / 2], size: [A + t, h, t] },
    { name: 'WallWest', pos: [-A / 2, y, 0], size: [t, h, A + t] },
    { name: 'WallEast', pos: [A / 2, y, 0], size: [t, h, A + t] },
  ];
}

export type RoomCheck = 'spawnReserve' | 'containment' | 'reachability' | 'clearWidth' | 'pickupClearance' | 'cameraReadability' | 'support' | 'symmetry';
export const ROOM_CHECKS: readonly RoomCheck[] = ['spawnReserve', 'containment', 'reachability', 'clearWidth', 'pickupClearance', 'cameraReadability', 'support', 'symmetry'];

export interface DecorSlot { pos: Vec3; family: 0 | 1; yawDegrees: number }

export interface RoomReport {
  family: 'gameplay-room';
  /** Function = navigation/collision contracts; Form = shell, support, composition. Both must pass to build. */
  gates: { function: boolean; form: boolean };
  checks: Record<RoomCheck, boolean>;
  failures: string[];
  /** Deliberate departures from the doctrine, said out loud (doctrine: record exceptions, never drift). */
  exceptions: string[];
  /** The doctrine's gate question, answered from measurements. */
  strangestElement: string;
  symmetry: { mode: 'radial'; order: number; appliesTo: 'decor' };
  metrics: { narrowestGap: number | null; reachable: number; pickups: number; occludedPickups: number; obstaclesDropped: number };
}

export interface ArenaRoom {
  items: Vec3[];
  obstacles: RoomBox[];
  shell: RoomShellWall[];
  decor: DecorSlot[];
  report: RoomReport;
}

// ------------------------------------------------------------------ geometry

const r2 = (v: number): number => Math.round(v * 100) / 100;

/** Plan-view gap between two boxes (0 when they touch or overlap). */
export function planGap(a: RoomBox, b: RoomBox): number {
  const dx = Math.abs(a.pos[0] - b.pos[0]) - (a.size[0] + b.size[0]) / 2;
  const dz = Math.abs(a.pos[2] - b.pos[2]) - (a.size[2] + b.size[2]) / 2;
  if (dx <= 0 && dz <= 0) return 0;
  if (dx <= 0) return dz;
  if (dz <= 0) return dx;
  return Math.hypot(dx, dz);
}

/** Plan-view distance from a point to a box (0 inside). */
export function pointBoxDistance(x: number, z: number, b: RoomBox): number {
  const dx = Math.max(0, Math.abs(x - b.pos[0]) - b.size[0] / 2);
  const dz = Math.max(0, Math.abs(z - b.pos[2]) - b.size[2] / 2);
  return Math.hypot(dx, dz);
}

/** Does the 3D segment p→q pass through box b? (slab test) */
export function segmentHitsBox(p: Vec3, q: Vec3, b: RoomBox): boolean {
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 3; k += 1) {
    const d = q[k] - p[k];
    const lo = b.pos[k] - b.size[k] / 2;
    const hi = b.pos[k] + b.size[k] / 2;
    if (Math.abs(d) < 1e-9) {
      if (p[k] < lo || p[k] > hi) return false;
      continue;
    }
    let a = (lo - p[k]) / d;
    let c = (hi - p[k]) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
    if (t0 > t1) return false;
  }
  return true;
}

/** Interior wall faces as boxes (for gap checks against the shell). */
function shellSolids(arenaSize: number, rules: RoomRules): RoomBox[] {
  return arenaShell(arenaSize, rules).map((w) => ({ pos: w.pos, size: w.size }));
}

/** Pickups whose follow-camera sight line is blocked by a solid. */
export function occludedPickups(items: Vec3[], obstacles: RoomBox[], rules: RoomRules = GAMEPLAY_ROOM_RULES): number[] {
  const out: number[] = [];
  items.forEach((it, i) => {
    const cam: Vec3 = [it[0] + rules.cameraOffset[0], it[1] + rules.cameraOffset[1], it[2] + rules.cameraOffset[2]];
    if (obstacles.some((o) => segmentHitsBox(cam, it, o))) out.push(i);
  });
  return out;
}

/** Pickups the player can walk to from the spawn (grid flood fill with obstacles grown by the player radius). */
export function reachablePickups(arenaSize: number, items: Vec3[], obstacles: RoomBox[], spawn: Vec3 = [0, 1.2, 0], rules: RoomRules = GAMEPLAY_ROOM_RULES): boolean[] {
  const cell = rules.navCell;
  const inner = arenaSize / 2 - rules.wallThickness / 2 - rules.playerRadius;
  const n = Math.max(2, Math.ceil((inner * 2) / cell));
  const toIdx = (x: number, z: number): [number, number] => [Math.floor((x + inner) / cell), Math.floor((z + inner) / cell)];
  const centre = (gx: number, gz: number): [number, number] => [-inner + (gx + 0.5) * cell, -inner + (gz + 0.5) * cell];
  const blocked = new Uint8Array(n * n);
  for (let gz = 0; gz < n; gz += 1) {
    for (let gx = 0; gx < n; gx += 1) {
      const [x, z] = centre(gx, gz);
      // Low blocks the player can jump onto still count as walls here: the self-test and touch players walk.
      if (obstacles.some((o) => pointBoxDistance(x, z, o) < rules.playerRadius)) blocked[gz * n + gx] = 1;
    }
  }
  const seen = new Uint8Array(n * n);
  const [sx, sz] = toIdx(spawn[0], spawn[2]);
  const queue: number[] = [];
  if (sx >= 0 && sz >= 0 && sx < n && sz < n && !blocked[sz * n + sx]) {
    seen[sz * n + sx] = 1;
    queue.push(sz * n + sx);
  }
  for (let qi = 0; qi < queue.length; qi += 1) {
    const id = queue[qi];
    const gx = id % n;
    const gz = (id - gx) / n;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      const nid = nz * n + nx;
      if (seen[nid] || blocked[nid]) continue;
      seen[nid] = 1;
      queue.push(nid);
    }
  }
  // A pickup counts as reached when any free cell within its trigger reach (0.7 + player radius) was reached.
  const reach = 0.7 + rules.playerRadius;
  return items.map(([x, , z]) => {
    const [cx, cz] = toIdx(x, z);
    const span = Math.ceil(reach / cell);
    for (let gz = cz - span; gz <= cz + span; gz += 1) {
      for (let gx = cx - span; gx <= cx + span; gx += 1) {
        if (gx < 0 || gz < 0 || gx >= n || gz >= n || !seen[gz * n + gx]) continue;
        const [px, pz] = centre(gx, gz);
        if (Math.hypot(px - x, pz - z) <= reach) return true;
      }
    }
    return false;
  });
}

/** Every pairwise plan gap between solids that is neither sealed (0) nor a real passage. */
function snagGaps(obstacles: RoomBox[], shell: RoomBox[], rules: RoomRules): number[] {
  const out: number[] = [];
  const all = [...obstacles];
  for (let i = 0; i < obstacles.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const g = planGap(obstacles[i], all[j]);
      if (g > 0 && g < rules.clearWidth) out.push(g);
    }
    for (const w of shell) {
      const g = planGap(obstacles[i], w);
      if (g > 0 && g < rules.clearWidth) out.push(g);
    }
  }
  return out;
}

function narrowestGap(obstacles: RoomBox[], shell: RoomBox[]): number | null {
  let best: number | null = null;
  for (let i = 0; i < obstacles.length; i += 1) {
    for (let j = i + 1; j < obstacles.length; j += 1) {
      const g = planGap(obstacles[i], obstacles[j]);
      if (g > 0 && (best === null || g < best)) best = g;
    }
    for (const w of shell) {
      const g = planGap(obstacles[i], w);
      if (g > 0 && (best === null || g < best)) best = g;
    }
  }
  return best === null ? null : r2(best);
}

// ------------------------------------------------------------------ decor

/**
 * Decor ring outside the walls, composed by the doctrine instead of random
 * angles: radial symmetry declared up front, expressed as two sparse
 * lower-order families (A and B) offset by one sector and alternating, each
 * prop facing the room centre (semantic front inward).
 */
export function radialDecor(arenaSize: number, seedText: string): { slots: DecorSlot[]; order: number } {
  let state = hashString(`decor-ring:${seedText}`) || 1;
  const rand = (): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  const A = arenaSize;
  const per = Math.max(4, Math.min(10, Math.round((10 + Math.round(A / 3)) / 2)));
  const total = per * 2;
  const ringA = A / 2 + 3.5 + rand() * 1.5;
  const ringB = ringA + 3 + rand() * 2;
  const phase = rand() * ((Math.PI * 2) / total);
  const slots: DecorSlot[] = [];
  for (let i = 0; i < total; i += 1) {
    const family = (i % 2) as 0 | 1;
    const angle = phase + (i / total) * Math.PI * 2;
    const radius = family === 0 ? ringA : ringB;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // face the room centre: yaw so local -Z points at the origin
    const yaw = Math.round(((Math.atan2(x, z) * 180) / Math.PI + 360) % 360);
    slots.push({ pos: [r2(x), 0, r2(z)], family, yawDegrees: yaw });
  }
  return { slots, order: per };
}

// ------------------------------------------------------------------ design + validate

/** Validates an arena room against the gameplay-room gates. Pure; used by design and by tests. */
export function validateArenaRoom(
  arenaSize: number, items: Vec3[], obstacles: RoomBox[], decor: { slots: DecorSlot[]; order: number },
  rules: RoomRules = GAMEPLAY_ROOM_RULES, obstaclesDropped = 0,
): RoomReport {
  const shell = arenaShell(arenaSize, rules);
  const solids = shellSolids(arenaSize, rules);
  const failures: string[] = [];
  const half = arenaSize / 2;

  const spawnOk = obstacles.every((o) => pointBoxDistance(0, 0, o) >= rules.spawnReserve);
  if (!spawnOk) failures.push(`spawnReserve: an obstacle is inside the ${rules.spawnReserve} m player envelope around the spawn`);

  // corners overlap (each wall reaches past the neighbour's centre line) and walls are thick enough to stop the player
  const ns = shell.filter((w) => w.name === 'WallNorth' || w.name === 'WallSouth');
  const we = shell.filter((w) => w.name === 'WallWest' || w.name === 'WallEast');
  const sealed = ns.every((w) => w.size[0] / 2 >= half + rules.wallThickness / 2 - 1e-6)
    && we.every((w) => w.size[2] / 2 >= half + rules.wallThickness / 2 - 1e-6)
    && shell.every((w) => Math.min(w.size[0], w.size[2]) >= rules.playerRadius * 2);
  const inside = items.every(([x, , z]) => Math.max(Math.abs(x), Math.abs(z)) <= half - rules.wallThickness / 2 - rules.playerRadius)
    && obstacles.every((o) => Math.abs(o.pos[0]) + o.size[0] / 2 <= half && Math.abs(o.pos[2]) + o.size[2] / 2 <= half);
  const containmentOk = sealed && inside;
  if (!containmentOk) failures.push('containment: shell has a leak or a pickup/obstacle sits outside the room');

  const reach = reachablePickups(arenaSize, items, obstacles, [0, 1.2, 0], rules);
  const reachable = reach.filter(Boolean).length;
  const reachOk = reachable === items.length;
  if (!reachOk) failures.push(`reachability: ${items.length - reachable} pickup(s) cannot be walked to from the spawn`);

  const snags = snagGaps(obstacles, solids, rules);
  const clearOk = snags.length === 0;
  if (!clearOk) failures.push(`clearWidth: ${snags.length} gap(s) narrower than ${rules.clearWidth} m (narrowest ${r2(Math.min(...snags))} m)`);

  const crowded = items.filter(([x, , z]) => obstacles.some((o) => pointBoxDistance(x, z, o) < rules.pickupClearance)).length;
  const pickupOk = crowded === 0;
  if (!pickupOk) failures.push(`pickupClearance: ${crowded} pickup(s) have a solid within ${rules.pickupClearance} m`);

  const occluded = occludedPickups(items, obstacles, rules);
  const cameraOk = occluded.length === 0;
  if (!cameraOk) failures.push(`cameraReadability: ${occluded.length} pickup(s) hidden from the follow camera`);

  const supportOk = obstacles.every((o) => Math.abs(o.pos[1] - o.size[1] / 2) <= rules.supportTolerance) && decor.slots.every((s) => Math.abs(s.pos[1]) <= rules.supportTolerance);
  if (!supportOk) failures.push('support: a floor prop floats above or sinks below the floor');

  const symmetryOk = decor.slots.length === decor.order * 2 && decor.slots.every((s, i) => s.family === i % 2);
  if (!symmetryOk) failures.push('symmetry: decor ring does not follow its declared radial order');

  const checks: Record<RoomCheck, boolean> = {
    spawnReserve: spawnOk, containment: containmentOk, reachability: reachOk, clearWidth: clearOk,
    pickupClearance: pickupOk, cameraReadability: cameraOk, support: supportOk, symmetry: symmetryOk,
  };
  const gap = narrowestGap(obstacles, solids);
  const strangest = failures[0]
    || (gap !== null ? `narrowest passage is ${gap} m (limit ${rules.clearWidth} m)` : 'no passage between solids: every obstacle stands free in open floor');
  return {
    family: 'gameplay-room',
    gates: { function: spawnOk && reachOk && clearOk && pickupOk && cameraOk, form: containmentOk && supportOk && symmetryOk },
    checks,
    failures,
    exceptions: [
      'Pickups hover 1.2 m above the floor by design (floating collectibles), so they are exempt from floor support.',
      'Gameplay obstacles are seeded and asymmetric (symmetry mode none); radial symmetry is declared for the decor ring only.',
      'Primary arrival does not apply: the player spawns at the room centre, inside the reserved envelope.',
    ],
    strangestElement: strangest,
    symmetry: { mode: 'radial', order: decor.order, appliesTo: 'decor' },
    metrics: { narrowestGap: gap, reachable, pickups: items.length, occludedPickups: occluded.length, obstaclesDropped },
  };
}

/**
 * Seeded arena room that passes the gameplay-room gates. Pickup positions are
 * the same as the original E1 layout (same seed → same pickups); obstacles are
 * proposed from the same stream and kept only when every gate still holds, so
 * a room is never shipped with a hidden, unreachable or snagging layout.
 * Throws when even the obstacle-free room fails (LAYOUT_INVALID).
 */
export function designArenaRoom(plan: Pick<GamePlan, 'arenaSize' | 'collectibleCount' | 'obstacleCount'>, seedText: string, rules: RoomRules = GAMEPLAY_ROOM_RULES): ArenaRoom {
  let state = hashString(seedText) || 1;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const half = plan.arenaSize / 2 - 2.5;
  const items: Vec3[] = [];
  for (let i = 0; i < plan.collectibleCount; i += 1) {
    const angle = (i / plan.collectibleCount) * Math.PI * 2 + rand() * 0.6;
    const radius = 4 + rand() * (half - 4);
    items.push([r2(Math.cos(angle) * radius), 1.2, r2(Math.sin(angle) * radius)]);
  }
  const solids = shellSolids(plan.arenaSize, rules);
  const obstacles: RoomBox[] = [];
  let guard = 0;
  while (obstacles.length < plan.obstacleCount && guard < 400) {
    guard += 1;
    const x = (rand() * 2 - 1) * half;
    const z = (rand() * 2 - 1) * half;
    const sx = 1 + rand() * 2.5;
    const sz = 1 + rand() * 2.5;
    const sy = 1 + rand() * 2;
    const size: Vec3 = [r2(sx), r2(sy), r2(sz)];
    // support: the block stands exactly on the floor (centre at half its rounded height)
    const box: RoomBox = { pos: [r2(x), size[1] / 2, r2(z)], size };
    // spawnReserve + pickupClearance (the E1 rules, now measured as real plan distance)
    if (pointBoxDistance(0, 0, box) < rules.spawnReserve) continue;
    if (items.some(([ix, , iz]) => pointBoxDistance(ix, iz, box) < rules.pickupClearance)) continue;
    // clearWidth: no snag pocket against another obstacle or the shell
    if ([...obstacles, ...solids].some((o) => { const g = planGap(box, o); return g > 0 && g < rules.clearWidth; })) continue;
    // cameraReadability: never hide a pickup from the follow camera
    if (occludedPickups(items, [box], rules).length) continue;
    // reachability: never wall a pickup off
    const next = [...obstacles, box];
    if (!reachablePickups(plan.arenaSize, items, next, [0, 1.2, 0], rules).every(Boolean)) continue;
    obstacles.push(box);
  }
  const decor = radialDecor(plan.arenaSize, seedText.replace(/:repair\d+$/, ''));
  const report = validateArenaRoom(plan.arenaSize, items, obstacles, decor, rules, Math.max(0, plan.obstacleCount - obstacles.length));
  if (!report.gates.function || !report.gates.form) {
    throw new Error(`Room design gates failed: ${report.failures.join('; ')}`);
  }
  return { items, obstacles, shell: arenaShell(plan.arenaSize, rules), decor: decor.slots, report };
}

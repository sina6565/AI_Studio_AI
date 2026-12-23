/**
 * Layout of the hero universe and the scroll camera that flies through it.
 *
 * The universe is painted art (core + six illustrated planets) placed in a
 * 2D "world space" measured in R units, R being a size chosen from the
 * viewport. The camera is a single CSS transform: it looks at a focus point
 * (fx, fy) at zoom k, and places that point either at the hero origin (the
 * core's spot beside the sign-in panel) or at the screen centre. Pure maths,
 * free of React/DOM, so it is unit-tested.
 */
import type { WorldKey } from './worlds';
import { WORLD_COUNT, WORLD_LEN, DIVE_END, HERO_HOLD, clamp01, easeInOutCubic, worldLocal, worldStart } from './journey';

export interface Spot {
  /** Centre, in R units from the core centre (LTR; mirrored for RTL). */
  x: number;
  y: number;
  /** Diameter in R units. */
  d: number;
}

/** Composition after the owner's hero art: core in the middle, six worlds around it. */
export const SPOTS: Record<WorldKey, Spot> = {
  game: { x: -2.42, y: -0.86, d: 0.92 },
  web: { x: -1.2, y: -1.22, d: 0.98 },
  video: { x: 1.3, y: -1.08, d: 0.98 },
  audio: { x: -2.86, y: 0.3, d: 1.08 },
  character: { x: -1.5, y: 0.92, d: 1.2 },
  threeD: { x: 1.58, y: 0.86, d: 1.14 },
};

/** Core box (the gold planet + its film-strip S), in R units. */
export const CORE_D = 2.15;

/** Horizontal extent of the system (R units, LTR) — used to fit narrow screens. */
export const SYSTEM_LEFT = -3.45;
export const SYSTEM_RIGHT = 2.2;
export const SYSTEM_TOP = -1.75;
export const SYSTEM_BOTTOM = 1.62;

export interface Cam {
  fx: number;
  fy: number;
  k: number;
  /** 0 = focus sits at the hero origin, 1 = focus sits at the screen centre. */
  center: number;
}

export interface CamFrame extends Cam {
  /** Index of the world whose scene is (partly) revealed, or -1. */
  world: number;
  /** 0..1 how far that world's scene has opened over the universe. */
  reveal: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function mixCam(a: Cam, b: Cam, t: number): Cam {
  const e = easeInOutCubic(clamp01(t));
  return {
    fx: lerp(a.fx, b.fx, e),
    fy: lerp(a.fy, b.fy, e),
    // Zoom interpolates geometrically so a fly-in feels constant-speed.
    k: a.k * Math.pow(b.k / a.k, e),
    center: lerp(a.center, b.center, e),
  };
}

export interface ViewFit {
  /** Px per R unit. */
  R: number;
  /** Viewport height in px. */
  vh: number;
  /** RTL mirrors the composition. */
  rtl: boolean;
}

export const spotOf = (key: WorldKey, rtl: boolean): Spot => {
  const s = SPOTS[key];
  return rtl ? { ...s, x: -s.x } : s;
};

export const HERO_CAM: Cam = { fx: 0, fy: 0, k: 1, center: 0 };
export const CORE_CAM: Cam = { fx: 0, fy: 0.05, k: 3.1, center: 1 };
export const OUTRO_CAM: Cam = { fx: -0.6, fy: 0, k: 0.82, center: 1 };

/** Close-up on a planet: it fills ~70% of the viewport height. */
export function closeCam(key: WorldKey, v: ViewFit): Cam {
  const s = spotOf(key, v.rtl);
  return { fx: s.x, fy: s.y, k: (0.7 * v.vh) / (s.d * v.R), center: 1 };
}

/** Between two worlds the camera pulls back to see both planets. */
export function betweenCam(a: WorldKey, b: WorldKey, v: ViewFit): Cam {
  const sa = spotOf(a, v.rtl);
  const sb = spotOf(b, v.rtl);
  const dist = Math.hypot(sa.x - sb.x, sa.y - sb.y) + (sa.d + sb.d) / 2;
  return { fx: (sa.x + sb.x) / 2, fy: (sa.y + sb.y) / 2, k: Math.max(0.9, Math.min(2.2, (0.82 * v.vh) / (dist * v.R))), center: 1 };
}

/** Phases inside one world's segment (local t in 0..1). */
export const PHASE = { approach: 0.26, enter: 0.42, leave: 0.68, out: 0.78 } as const;

/**
 * How far past the close-up the camera dives (v3: 16×, was 2.4×): the planet
 * grows until the camera is truly inside it, and the world opens from within.
 */
export const DIVE_ZOOM = 16;

/** The camera (and world reveal) at journey position u. */
export function cameraAt(u: number, keys: WorldKey[], v: ViewFit): CamFrame {
  const none = { world: -1, reveal: 0 };
  if (u <= HERO_HOLD) return { ...HERO_CAM, ...none };
  const coreArrive = DIVE_END - 0.25;
  if (u < DIVE_END) return { ...mixCam(HERO_CAM, CORE_CAM, (u - HERO_HOLD) / (coreArrive - HERO_HOLD)), ...none };
  const end = worldStart(WORLD_COUNT - 1) + WORLD_LEN;
  if (u >= end) return { ...OUTRO_CAM, ...none };
  const i = Math.min(WORLD_COUNT - 1, Math.max(0, Math.floor((u - DIVE_END) / WORLD_LEN)));
  const t = worldLocal(u, i);
  const key = keys[i];
  const close = closeCam(key, v);
  const inside: Cam = { ...close, k: close.k * DIVE_ZOOM };
  const prev = i === 0 ? CORE_CAM : betweenCam(keys[i - 1], key, v);
  const next = i === WORLD_COUNT - 1 ? OUTRO_CAM : betweenCam(key, keys[i + 1], v);
  if (t < PHASE.approach) return { ...mixCam(prev, close, t / PHASE.approach), ...none };
  if (t < PHASE.enter) {
    const p = (t - PHASE.approach) / (PHASE.enter - PHASE.approach);
    return { ...mixCam(close, inside, p), world: i, reveal: easeInOutCubic(p) };
  }
  if (t < PHASE.leave) return { ...inside, world: i, reveal: 1 };
  if (t < PHASE.out) {
    const p = (t - PHASE.leave) / (PHASE.out - PHASE.leave);
    return { ...mixCam(inside, close, p), world: i, reveal: 1 - easeInOutCubic(p) };
  }
  return { ...mixCam(close, next, (t - PHASE.out) / (1 - PHASE.out)), ...none };
}

/**
 * Radius (px) of the window through which a world is seen while the camera
 * dives into its planet: the world first shows only inside the planet's own
 * disk (so the camera visibly passes through the surface), then opens to the
 * whole screen. `open` is the 0..1 reveal, `planetR` the planet's on-screen
 * radius at the current zoom, `diag` half the screen diagonal.
 */
export function portalRadius(open: number, planetR: number, diag: number): number {
  if (open <= 0) return 0;
  const inside = Math.min(planetR * 0.97, diag);
  return Math.min(diag, Math.max(inside, diag * open * open));
}

/** How many of a world's six steps are lit at journey position u (0..6). */
export function stepsLit(u: number, i: number): number {
  const t = worldLocal(u, i);
  return Math.max(0, Math.min(6, Math.floor(((t - PHASE.enter + 0.02) / 0.24) * 6) + 1));
}

/** Screen position (px) of a world-space point under camera c. */
export function project(c: Cam, x: number, y: number, origin: { x: number; y: number }, screen: { w: number; h: number }, R: number): { x: number; y: number } {
  const ax = lerp(origin.x, screen.w / 2, c.center);
  const ay = lerp(origin.y, screen.h / 2, c.center);
  return { x: ax + (x - c.fx) * R * c.k, y: ay + (y - c.fy) * R * c.k };
}

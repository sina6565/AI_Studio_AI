/**
 * Pure motion maths for the cinematic universe: the orbit, the pointer
 * parallax and the planet dive / zoom-out between /universe and /world/:key.
 * Kept free of DOM access so it is unit-tested (cosmos.test.ts).
 */
import { isCosmosKey, type CosmosKey } from './cosmosWorlds';

/** One lap of the ring, in seconds: slow and cinematic, but clearly alive. */
export const COSMOS_LAP_SECONDS = 38;
/** Phones and low-power devices turn a little slower (less to repaint). */
export const COSMOS_LAP_SECONDS_LITE = 56;
export const COSMOS_TILT = 0.34;

/** Planet dive into a world, and the zoom back out to the universe (ms). */
export const DIVE_MS = 1150;
export const ARRIVE_MS = 1000;
export const RETURN_MS = 900;
export const DIVE_EASE = 'cubic-bezier(.7, 0, .2, 1)';

export interface OrbitPose {
  x: number;
  y: number;
  /** -1 far side … 1 near side. */
  depth: number;
  scale: number;
  blur: number;
  light: number;
  z: number;
  angle: number;
}

/**
 * Pose of planet `i` of `n` at time `t` (s) on an ellipse of half-width `rx`.
 * RTL mirrors the direction of travel so the ring reads the same way round.
 */
export function orbitPose(i: number, n: number, t: number, rx: number, opts: { rtl?: boolean; lap?: number; tilt?: number } = {}): OrbitPose {
  const dir = opts.rtl ? -1 : 1;
  const lap = opts.lap ?? COSMOS_LAP_SECONDS;
  const tilt = opts.tilt ?? COSMOS_TILT;
  const angle = (i / n) * Math.PI * 2 + (t / lap) * Math.PI * 2 * dir + Math.PI * 0.55;
  const depth = Math.sin(angle);
  const near = (depth + 1) / 2;
  return {
    x: Math.cos(angle) * rx * dir,
    y: depth * rx * tilt,
    depth,
    scale: 0.5 + 0.5 * near,
    blur: depth < -0.15 ? (-depth - 0.15) * 2.4 : 0,
    light: 0.42 + 0.58 * near,
    z: depth < 0 ? 1 : 4,
    angle,
  };
}

/** Pointer parallax: layer `depth` (0 = sky … 1 = nearest) moves up to `max` px. */
export function parallax(px: number, py: number, depth: number, max = 28): { x: number; y: number } {
  const c = (v: number) => Math.max(-1, Math.min(1, v));
  return { x: -c(px) * max * depth, y: -c(py) * max * depth };
}

export interface Rect { left: number; top: number; width: number; height: number }

/**
 * The dive: the clicked planet flies to the centre and swells until it covers
 * the whole viewport (the camera passes through its atmosphere).
 */
export function diveTarget(from: Rect, vw: number, vh: number): { dx: number; dy: number; scale: number } {
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  const cover = Math.hypot(vw, vh) * 1.15;
  return { dx: vw / 2 - cx, dy: vh / 2 - cy, scale: cover / Math.max(1, from.width) };
}

/** Router state handed from the universe to a world page, and back. */
export interface DiveState { cosmosDive: CosmosKey }
export interface ReturnState { cosmosReturn: CosmosKey }

export function diveKey(state: unknown): CosmosKey | null {
  const v = state && typeof state === 'object' ? (state as { cosmosDive?: unknown }).cosmosDive : undefined;
  return isCosmosKey(v) ? v : null;
}

export function returnKey(state: unknown): CosmosKey | null {
  const v = state && typeof state === 'object' ? (state as { cosmosReturn?: unknown }).cosmosReturn : undefined;
  return isCosmosKey(v) ? v : null;
}

export const easeInOutCubic = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** Magnetic pull for buttons: offset toward the pointer, capped at `max` px. */
export function magnet(dx: number, dy: number, w: number, h: number, max = 10): { x: number; y: number } {
  const nx = Math.max(-1, Math.min(1, dx / Math.max(1, w / 2)));
  const ny = Math.max(-1, Math.min(1, dy / Math.max(1, h / 2)));
  return { x: nx * max, y: ny * max };
}

/** Motion budget: reduced motion, Data Saver, few cores or little memory → lite. */
export function motionTier(env: { reduced: boolean; saveData?: boolean; cores?: number; memory?: number; narrow?: boolean }): 'off' | 'lite' | 'full' {
  if (env.reduced) return 'off';
  if (env.saveData || (env.cores ?? 8) <= 4 || (env.memory ?? 8) <= 4 || env.narrow) return 'lite';
  return 'full';
}

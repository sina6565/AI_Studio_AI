/**
 * Scroll journey timeline for the cinematic landing.
 *
 * The page maps scroll position to one number `u` (viewport-heights inside the
 * sticky track). The camera (./universe) and the HTML overlays read the same
 * damped value from `journey`, so they never drift apart. Pure helpers only.
 *
 *   0 ─ hero ─ 0.55 ─ fly into the energy core ─ 2.0 ─ GAME ─ WEB ─ VIDEO ─ AUDIO ─ CHARACTER ─ 3D ─ outro
 */

export const HERO_HOLD = 0.55;
export const DIVE_END = 2.0;
/** v3: 2.4 viewport-heights per world (was 1.6) — a slower, deeper fly-in. */
export const WORLD_LEN = 2.4;
export const WORLD_COUNT = 6;
export const OUTRO = 0.7;
export const JOURNEY_TOTAL = DIVE_END + WORLD_LEN * WORLD_COUNT + OUTRO;

/** Shared mutable state (read every frame, never triggers React renders). */
export const journey = {
  /** Raw scroll target in journey units. */
  target: 0,
  /** Damped value the camera and overlays render with. */
  smooth: 0,
  /** Pointer in -1..1 for subtle parallax. */
  pointerX: 0,
  pointerY: 0,
};

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

/** Camera smoothing for the scroll flight (lower = smoother, more cinematic glide). */
export const CAMERA_DAMPING = 2.4;

/** Frame-rate independent exponential damping (lambda ~ responsiveness). */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

export const worldStart = (i: number): number => DIVE_END + i * WORLD_LEN;

/** Local 0..1 progress inside world i's segment (may be <0 or >1 outside it). */
export const worldLocal = (u: number, i: number): number => (u - worldStart(i)) / WORLD_LEN;

/** Index of the world whose segment contains u, or -1 before the first world. */
export function worldIndexAt(u: number): number {
  if (u < DIVE_END) return -1;
  return Math.min(WORLD_COUNT - 1, Math.floor((u - DIVE_END) / WORLD_LEN));
}

/** Opacity of world i's in-world content (title, steps, buttons) at u. */
export function worldContentOpacity(u: number, i: number): number {
  const t = worldLocal(u, i);
  return smoothstep(0.37, 0.45, t) * (1 - smoothstep(0.66, 0.72, t));
}

/** Hero overlay opacity (fades as the camera leaves for the core). */
export const heroOpacity = (u: number): number => 1 - smoothstep(0.3, 0.85, u);

/** Golden flash while the camera passes through the energy core. */
export function coreFlash(u: number): number {
  return smoothstep(1.35, 1.78, u) * (1 - smoothstep(1.9, 2.3, u));
}

/** Six-stage journey bar: space → planets → core → digital city → creative worlds → founder access. */
export function journeyStage(u: number): number {
  if (u < HERO_HOLD) return 0;
  if (u < 1.2) return 1;
  if (u < DIVE_END) return 2;
  if (u >= worldStart(WORLD_COUNT - 1) + WORLD_LEN) return 5;
  return worldIndexAt(u) < 3 ? 3 : 4;
}

/** Journey position (u) each stage jumps to when clicked. */
export const STAGE_TARGETS = [0, 0.9, 1.8, worldStart(0) + 0.6, worldStart(3) + 0.6, JOURNEY_TOTAL];

/** Journey position that shows world i's scene fully open. */
export const worldFocusU = (i: number): number => worldStart(i) + WORLD_LEN * 0.53;

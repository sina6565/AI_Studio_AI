/**
 * Scroll journey timeline for the cinematic landing.
 *
 * The page maps scroll position to a single number `u` (in viewport-heights
 * inside the sticky track). Both the WebGL scene and the HTML overlays read
 * the same damped value from `journey`, so camera and content never drift
 * apart. Pure helpers only — unit-testable and free of React/three imports.
 */

export const HERO_HOLD = 0.7;
export const DIVE_END = 2.0;
export const WORLD_LEN = 1.5;
export const WORLD_COUNT = 6;
export const OUTRO = 0.6;
export const JOURNEY_TOTAL = DIVE_END + WORLD_LEN * WORLD_COUNT + OUTRO;

/** Shared mutable state (read every frame, never triggers React renders). */
export const journey = {
  /** Raw scroll target in journey units. */
  target: 0,
  /** Damped value the scene and overlays render with. */
  smooth: 0,
  /** Pointer in -1..1 for subtle parallax. */
  pointerX: 0,
  pointerY: 0,
  /** Horizontal framing shift: + pushes the planet system left (LTR panel on the right). */
  frameShift: 0,
  /** Whether the scene should render at all (track on screen, tab visible). */
  active: true,
  /**
   * performance.now()/1000 when the core starts forming (after the intro, or
   * on mount when the intro is skipped). -1 = not started yet.
   */
  formStart: -1,
  /**
   * True when the core should be shown already formed (the page handed over
   * from the poster, which shows the settled universe). Overrides formStart.
   */
  formSettled: false,
  /**
   * Portrait only: the free band between the header and the hero copy, as
   * fractions of the viewport height. The camera fits the planet system inside it.
   */
  stageTop: 0.08,
  stageBottom: 0.58,
};

export interface PortraitFitInput {
  /** Horizontal half-extent of the system in world units (orbit + ringed planets). */
  reach: number;
  /** Vertical half-extent of the system seen from the camera, per unit of distance-free world size. */
  verticalHalf: number;
  /** tan(vertical fov / 2). */
  halfTan: number;
  /** width / height (< 1 in portrait). */
  aspect: number;
  /** Free band, as fractions of the viewport height. */
  top: number;
  bottom: number;
}

/**
 * Portrait framing: the camera distance that fits the system both inside the
 * screen width and inside the free band, and the band centre the core should
 * sit at (fraction of the height from the top).
 */
export function portraitFit({ reach, verticalHalf, halfTan, aspect, top, bottom }: PortraitFitInput): { dist: number; center: number } {
  const t = clamp01(Math.min(top, bottom));
  const b = clamp01(Math.max(top, bottom));
  const band = Math.max(0.2, b - t);
  const byWidth = reach / (halfTan * aspect * 0.985);
  const byHeight = verticalHalf / (halfTan * band * 0.98);
  return { dist: Math.max(byWidth, byHeight), center: (t + b) / 2 };
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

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

/** Opacity of world i's in-world content at journey position u. */
export function worldContentOpacity(u: number, i: number): number {
  const t = worldLocal(u, i);
  const last = i === WORLD_COUNT - 1;
  return smoothstep(0.26, 0.42, t) * (last ? 1 - smoothstep(1.08, 1.3, t) : 1 - smoothstep(0.84, 0.97, t));
}

/** Hero overlay opacity (fades as the camera starts the dive). */
export const heroOpacity = (u: number): number => 1 - smoothstep(0.32, 0.95, u);

/** Golden flash while the camera passes through the energy core. */
export function coreFlash(u: number): number {
  return smoothstep(1.55, 1.9, u) * (1 - smoothstep(1.95, 2.35, u));
}

/** The six-stage journey bar: space → planets → core → digital city → creative worlds → founder access. */
export function journeyStage(u: number): number {
  if (u < HERO_HOLD) return 0;
  if (u < 1.45) return 1;
  if (u < DIVE_END) return 2;
  const w = worldIndexAt(u);
  if (u >= worldStart(WORLD_COUNT - 1) + WORLD_LEN) return 5;
  return w < 3 ? 3 : 4;
}

/** Journey position (u) each stage jumps to when clicked. */
export const STAGE_TARGETS = [0, 1.1, 1.85, worldStart(0) + 0.6, worldStart(3) + 0.6, JOURNEY_TOTAL];

/* ------------------------------------------------------------------ */
/* Core formation: a strong glow while the SINA core forms, which then */
/* calms down and disperses outward as a soft nebula haze.             */
/* ------------------------------------------------------------------ */

/** Glow level the core settles at once it has calmed down (fraction of peak). */
export const GLOW_CALM = 0.38;
/** Seconds after formation starts when the glow begins to calm down. */
export const GLOW_HOLD = 3.4;
/** Seconds after formation starts when the glow has fully calmed. */
export const GLOW_SETTLED = 8.6;
/** Haze dispersal window (seconds after formation starts). */
export const HAZE_FROM = 2.8;
export const HAZE_TO = 13;

/** A formation age at which every formation effect has finished. */
export const FORM_SETTLED_AGE = HAZE_TO + 1;

/** Seconds since the core started forming (0 while the intro still plays). */
export function formationAge(nowSec: number, formStart: number): number {
  return formStart < 0 ? 0 : Math.max(0, nowSec - formStart);
}

/** Core glow envelope 0..1: rises to full while forming, then calms to GLOW_CALM. */
export function formationGlow(age: number): number {
  const rise = smoothstep(0, 1.4, age);
  const calm = smoothstep(GLOW_HOLD, GLOW_SETTLED, age);
  return rise * (1 - (1 - GLOW_CALM) * calm);
}

/** How far the glow has dispersed outward into the scene as haze, 0..1. */
export const hazeSpread = (age: number): number => smoothstep(HAZE_FROM, HAZE_TO, age);

/**
 * Pure maths for the flagship WebGL universe on the home page (no three.js
 * import, so it is unit-tested in the main program). Units are scene units:
 * the gold core sits at the origin, the six worlds orbit on a tilted ring.
 */

export type Vec3 = [number, number, number];

export const ORBIT3D = {
  /** Ring radius (x and z) and how far the near half dips below the core. */
  radius: 6.3,
  tilt: 0.16,
  /** Seconds for one lap while nothing is hovered. */
  lapSeconds: 80,
  coreRadius: 2.35,
  planetRadius: 1.15,
  /** Overview camera. */
  overview: { pos: [0, 5.4, 24.5] as Vec3, fov: 36 },
} as const;

/** Where planet `i` of `n` sits for a ring rotation `angle` (radians). Front of the ring = +z (towards the camera). */
export function planetPosition(i: number, n: number, angle: number, rtl = false): Vec3 {
  const dir = rtl ? -1 : 1;
  const a = (i / n) * Math.PI * 2 * dir + angle * dir + Math.PI * 0.62;
  const x = Math.cos(a) * ORBIT3D.radius * dir;
  const z = Math.sin(a) * ORBIT3D.radius;
  // Tilt: the near half of the ring sits lower, the far half higher (seen from above).
  const y = -(z / ORBIT3D.radius) * ORBIT3D.radius * ORBIT3D.tilt;
  return [x, y, z];
}

/** Label visibility: every world stays named, dimmer at the back; hidden only while the core covers it. */
export function labelVisibility(p: Vec3): number {
  const near = nearness(p);
  if (near < 0.42 && Math.abs(p[0]) < ORBIT3D.coreRadius * 1.25) return 0;
  return 0.62 + 0.38 * near;
}

/** 0 = far side (behind the core), 1 = nearest point of the ring. */
export function nearness(p: Vec3): number {
  return (p[2] / ORBIT3D.radius + 1) / 2;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export interface CameraPose { pos: Vec3; look: Vec3; fov: number }

/**
 * Camera close-up on a planet: outside the ring, a little above, slightly
 * towards the viewer, with the planet offset to one side so the caption card
 * has room on the other (`side` = +1 puts the planet on the right of frame).
 */
export function planetPose(p: Vec3, distance: number, side: number): CameraPose {
  const len = Math.hypot(p[0], p[2]) || 1;
  const out: Vec3 = [p[0] / len, 0, p[2] / len];
  // Blend "outwards from the core" with "towards the overview camera" so the core stays in shot.
  const dx = out[0] * 0.55;
  const dz = out[2] * 0.55 + 0.85;
  const dy = 0.28;
  const dl = Math.hypot(dx, dy, dz);
  const pos: Vec3 = [p[0] + (dx / dl) * distance, p[1] + (dy / dl) * distance, p[2] + (dz / dl) * distance];
  // Right vector of a camera looking from pos to p (y up): forward × up.
  const fx = p[0] - pos[0];
  const fz = p[2] - pos[2];
  const fl = Math.hypot(fx, fz) || 1;
  const right: Vec3 = [-fz / fl, 0, fx / fl];
  const shift = distance * 0.3 * side;
  const look: Vec3 = [p[0] - right[0] * shift, p[1] - 0.08 * distance, p[2] - right[2] * shift];
  return { pos, look, fov: 34 };
}

/**
 * Scroll tour: `v` runs 0…n. 0 is the overview; k (1…n) is the close-up of
 * planet k-1. Each segment eases in the middle and holds at both ends, so a
 * planet stays framed while its caption is read.
 */
export function tourSegment(v: number, n: number): { from: number; to: number; t: number } {
  const c = Math.max(0, Math.min(n, v));
  const from = Math.min(n - 1, Math.floor(c));
  const frac = c - from;
  return { from, to: from + 1, t: c >= n ? 1 : smoothstep(0.3, 0.85, frac) };
}

/** Which world caption is on screen for tour value `v` (-1: none, the hero copy shows). */
export function activeTourWorld(v: number, n: number): number {
  if (v < 0.62) return -1;
  return Math.max(0, Math.min(n - 1, Math.round(v + 0.12) - 1));
}

/** Scroll progress of a tall section (0 at its top, 1 when its end reaches the viewport bottom). */
export function sectionProgress(top: number, height: number, viewport: number): number {
  const travel = Math.max(1, height - viewport);
  return clamp01(-top / travel);
}

/** The fly-in after a click: eased 0…1 over `seconds`. */
export function flyEase(elapsed: number, seconds = 1.25): number {
  const t = clamp01(elapsed / seconds);
  // ease-in-out cubic, a touch faster at the end (the camera "dives in").
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

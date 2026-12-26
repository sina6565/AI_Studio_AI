/**
 * Pure maths for the hero orbit (landing v3): six worlds on a tilted ellipse
 * around the SINA emblem. Depth drives scale, brightness, blur and stacking so
 * the back of the ring reads as far away (depth of field).
 */

export interface OrbitPoint {
  /** Offset from the orbit centre, in px. */
  x: number;
  y: number;
  /** -1 (far side, behind the emblem) … 1 (near side, in front). */
  depth: number;
  scale: number;
  /** Blur in px for the far side; 0 in front. */
  blur: number;
  /** 0.45 … 1 — far planets are dimmer. */
  light: number;
  z: number;
}

// Owner (2026-12-21): the home ring should turn noticeably more: slow and cinematic, but alive.
export const ORBIT_LAP_SECONDS = 52;
export const ORBIT_TILT = 0.4;

/** Where planet `i` of `n` sits at time `t` (s) on an ellipse with half-width `rx`. */
export function orbitPoint(i: number, n: number, t: number, rx: number, rtl = false, tilt = ORBIT_TILT, lap = ORBIT_LAP_SECONDS): OrbitPoint {
  const dir = rtl ? -1 : 1;
  // Start so the first world (GAME) sits front-left of the emblem.
  const a = ((i / n) * Math.PI * 2 + (t / lap) * Math.PI * 2 * dir + Math.PI * 0.62);
  const depth = Math.sin(a);
  const x = Math.cos(a) * rx * dir;
  const y = depth * rx * tilt;
  const near = (depth + 1) / 2;
  return {
    x,
    y,
    depth,
    scale: 0.56 + 0.44 * near,
    blur: depth < 0 ? -depth * 2.2 : 0,
    light: 0.45 + 0.55 * near,
    z: depth < 0 ? 1 : 3,
  };
}

/** Clamp a tilt so cards never rotate further than `max` degrees. */
export function tiltFor(px: number, py: number, max = 8): { rx: number; ry: number } {
  const c = (v: number) => Math.max(-1, Math.min(1, v));
  return { rx: -c(py) * max, ry: c(px) * max };
}

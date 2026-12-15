/**
 * Geometry for the 3D SINA film-reel logo. The 3D strip follows the same S as
 * the vector mark (components/brand/SinaReelMark), so the brand reads the same
 * in the header, the intro and the scene. Pure math — no three.js imports.
 */

type P2 = [number, number];
/** The mark's S as cubic Bézier segments in the SVG's 120×120 space (y down). */
export const REEL_SEGMENTS: [P2, P2, P2, P2][] = [
  [[88, 25], [72, 9], [30, 12], [31, 37]],
  [[31, 37], [32, 59], [87, 55], [89, 80]],
  [[89, 80], [91, 106], [47, 112], [29, 94]],
];

const cubic = (a: number, b: number, c: number, d: number, t: number): number => {
  const m = 1 - t;
  return m * m * m * a + 3 * m * m * t * b + 3 * m * t * t * c + t * t * t * d;
};

/** Point on the S at s∈[0,1] in SVG space. */
export function reelPoint2D(s: number): P2 {
  const n = REEL_SEGMENTS.length;
  const x = Math.min(n - 1e-9, Math.max(0, s) * n);
  const i = Math.floor(x);
  const t = x - i;
  const [p0, p1, p2, p3] = REEL_SEGMENTS[i];
  return [cubic(p0[0], p1[0], p2[0], p3[0], t), cubic(p0[1], p1[1], p2[1], p3[1], t)];
}

export interface ReelCurveOptions {
  /** Half-height of the S in scene units. */
  scale: number;
  /** z of the strip's outer edges. */
  depth: number;
  /** How far the middle of each loop bulges towards the camera. */
  bulge: number;
}

/**
 * Samples the S into 3D: centred on the origin, y up, curling around the core
 * (the strip comes forward in the middle and wraps back at its sides).
 */
export function reelCurvePoints(count: number, o: ReelCurveOptions): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let k = 0; k < count; k += 1) {
    const [px, py] = reelPoint2D(k / (count - 1));
    const x = ((px - 60) / 60) * o.scale;
    const y = (-(py - 60) / 60) * o.scale;
    const nx = x / o.scale;
    const z = o.depth + o.bulge * (1 - nx * nx);
    out.push([x, y, z]);
  }
  return out;
}

/** Approximate arc length of a polyline (used to tile film frames evenly). */
export function polylineLength(points: [number, number, number][]): number {
  let len = 0;
  for (let i = 1; i < points.length; i += 1) {
    const [ax, ay, az] = points[i - 1];
    const [bx, by, bz] = points[i];
    len += Math.hypot(bx - ax, by - ay, bz - az);
  }
  return len;
}

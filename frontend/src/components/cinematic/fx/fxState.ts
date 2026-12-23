/**
 * Per-frame state the landing's camera loop writes and the FX canvas / HUD
 * read. Mutable on purpose: it changes 60 times a second and must never
 * trigger a React render.
 */
export const fxState = {
  /** World whose scene is opening/open (-1 in open space). */
  world: -1,
  /** 0..1 how far that world's scene has opened. */
  reveal: 0,
  /** Radius in px of the circular portal the world opens through. */
  portalR: 0,
  /** 0..1 camera speed, drives warp streaks, letterbox and motion blur. */
  warp: 0,
  /** Screen-space travel direction of the camera (unit-ish vector). */
  dirX: 0,
  dirY: 0,
  /** Golden flash while passing through the energy core. */
  flash: 0,
  /** Hero overlay opacity (1 at the title, 0 once the journey starts). */
  hero: 1,
  /** World nearest to the camera, for the HUD (-1 before the first). */
  near: -1,
  /** Journey progress 0..1, for the HUD gauge. */
  progress: 0,
};

export type FxState = typeof fxState;

/** Starfield used by the warp effect and the title sequence. */
export interface Star { x: number; y: number; z: number; pz: number }

export function makeStars(n: number, rand: () => number = Math.random): Star[] {
  return Array.from({ length: n }, () => {
    const z = rand();
    return { x: rand() * 2 - 1, y: rand() * 2 - 1, z, pz: z };
  });
}

/**
 * Advance and draw a hyperspace starfield. `speed` 0..1. Stars stream out of
 * (cx, cy); at low speed they are dots, at high speed long streaks.
 */
export function drawWarp(
  ctx: CanvasRenderingContext2D,
  stars: Star[],
  w: number,
  h: number,
  cx: number,
  cy: number,
  speed: number,
  dt: number,
  color = '255, 236, 200',
  alpha = 1,
): void {
  if (alpha <= 0.01) return;
  const scale = Math.max(w, h) * 0.6;
  const v = 0.04 + speed * 2.6;
  ctx.lineCap = 'round';
  for (const s of stars) {
    s.pz = s.z;
    s.z -= v * dt;
    if (s.z <= 0.02) {
      s.x = Math.random() * 2 - 1;
      s.y = Math.random() * 2 - 1;
      s.z = 1;
      s.pz = 1;
      continue;
    }
    const sx = cx + (s.x / s.z) * scale;
    const sy = cy + (s.y / s.z) * scale;
    const px = cx + (s.x / (s.pz + speed * 0.08)) * scale;
    const py = cy + (s.y / (s.pz + speed * 0.08)) * scale;
    if (sx < -50 || sx > w + 50 || sy < -50 || sy > h + 50) {
      s.z = 0;
      continue;
    }
    const near = 1 - s.z;
    const a = Math.min(1, near * 1.4) * alpha;
    ctx.strokeStyle = `rgba(${color}, ${a.toFixed(3)})`;
    ctx.lineWidth = 0.6 + near * (1.4 + speed * 1.6);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(sx, sy);
    ctx.stroke();
  }
}

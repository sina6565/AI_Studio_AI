/**
 * Pure maths for the homepage world stage (owner, 2026-12-19):
 * glass feature chips orbit a rotating platform, and each world panel reacts
 * to its scroll position.
 */

export interface ChipPoint { x: number; y: number; depth: number; scale: number; opacity: number; z: number }

export const CHIP_LAP_SECONDS = 48;

/** Where chip `i` of `n` sits at time `t` on an ellipse (rx, ry) around the platform. */
export function chipPoint(i: number, n: number, t: number, rx: number, ry: number, rtl = false): ChipPoint {
  const dir = rtl ? -1 : 1;
  const a = (i / n) * Math.PI * 2 + (t / CHIP_LAP_SECONDS) * Math.PI * 2 * dir + Math.PI / 2;
  const depth = Math.sin(a);
  const near = (depth + 1) / 2;
  return {
    x: Math.cos(a) * rx * dir,
    y: depth * ry,
    depth,
    scale: 0.72 + 0.28 * near,
    opacity: 0.42 + 0.58 * near,
    z: depth < 0 ? 1 : 5,
  };
}

/**
 * Scroll progress of a panel: -1 when its centre is one viewport below the
 * viewport centre, 0 when centred, 1 when one viewport above. Clamped.
 */
export function panelProgress(top: number, height: number, viewport: number): number {
  const centre = top + height / 2;
  const p = (viewport / 2 - centre) / Math.max(1, viewport);
  return Math.max(-1, Math.min(1, p));
}

/** The panel nearest the viewport centre, or -1 when none is within half a viewport. */
export function activePanel(progress: number[]): number {
  let best = -1;
  let bestD = 0.5;
  progress.forEach((p, i) => {
    const d = Math.abs(p);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Character world: which build phase (0 wireframe, 1 mesh, 2 textured) the 3D model is in at time t. */
export const ASSEMBLY_CYCLE = 14;
export function assemblyPhase(t: number): { phase: 0 | 1 | 2; build: number; local: number } {
  const c = ((t % ASSEMBLY_CYCLE) + ASSEMBLY_CYCLE) % ASSEMBLY_CYCLE;
  // 0–3.5 s parts fly in (wireframe), 3.5–5.5 wireframe, 5.5–8.5 mesh, 8.5–13 textured, 13–14 parts lift away.
  const build = c < 3.5 ? c / 3.5 : c > 13 ? 1 - (c - 13) : 1;
  const phase: 0 | 1 | 2 = c < 5.5 ? 0 : c < 8.5 ? 1 : 2;
  return { phase, build: Math.max(0, Math.min(1, build)), local: c };
}

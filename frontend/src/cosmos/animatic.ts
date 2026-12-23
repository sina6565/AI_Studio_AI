/**
 * Storyboard → animatic, rendered in the browser (canvas + MediaRecorder →
 * WebM). CPU only, nothing leaves the visitor's machine. This file holds the
 * pure timeline maths; demos/VideoAnimatic.tsx draws and records it.
 */

export interface AnimaticShot { src: string; title: string }

/** How each shot moves: push in, pan, pull out, drift. */
export type CameraMove = 'push' | 'panL' | 'pull' | 'panR';
export const CAMERA_CYCLE: CameraMove[] = ['push', 'panL', 'pull', 'panR'];

/** Transition into each shot after the first. */
export type Cut = 'dissolve' | 'whip' | 'flash';
export const CUT_CYCLE: Cut[] = ['dissolve', 'whip', 'flash'];

export interface Segment { index: number; start: number; end: number; move: CameraMove; cut: Cut }

/** Cross-over between two shots, in seconds (clamped for short cuts). */
export function overlapFor(shotSeconds: number): number {
  return Math.min(0.7, shotSeconds * 0.22);
}

/**
 * Lays `count` shots over `total` seconds with an overlap between neighbours,
 * so the cut lasts exactly `total` seconds.
 */
export function buildTimeline(count: number, total: number): Segment[] {
  if (count <= 0 || total <= 0) return [];
  // n·d − (n−1)·o = total, o = overlapFor(d) ≈ 0.22·d (or 0.7)
  let d = total / count;
  for (let k = 0; k < 4; k += 1) d = (total + (count - 1) * overlapFor(d)) / count;
  const o = overlapFor(d);
  return Array.from({ length: count }, (_, i) => {
    const start = i * (d - o);
    return { index: i, start, end: i === count - 1 ? total : start + d, move: CAMERA_CYCLE[i % CAMERA_CYCLE.length], cut: CUT_CYCLE[i % CUT_CYCLE.length] };
  });
}

export interface FrameState {
  /** Shot on screen (and the next one while it crosses over). */
  a: number;
  b: number | null;
  /** 0 → 1 progress of the transition into `b`. */
  mix: number;
  /** 0 → 1 progress through shots a and b. */
  pa: number;
  pb: number;
}

export function frameAt(t: number, tl: Segment[]): FrameState {
  if (!tl.length) return { a: 0, b: null, mix: 0, pa: 0, pb: 0 };
  const tt = Math.max(0, Math.min(t, tl[tl.length - 1].end));
  const on = tl.filter((s) => tt >= s.start && tt <= s.end);
  const prog = (s: Segment) => (tt - s.start) / Math.max(0.001, s.end - s.start);
  if (on.length >= 2) {
    const [x, y] = on.slice(-2);
    const mix = (tt - y.start) / Math.max(0.001, x.end - y.start);
    return { a: x.index, b: y.index, mix: Math.max(0, Math.min(1, mix)), pa: prog(x), pb: prog(y) };
  }
  const s = on[0] ?? tl[tl.length - 1];
  return { a: s.index, b: null, mix: 0, pa: prog(s), pb: 0 };
}

/** Camera transform for a shot at progress p (scale ≥ 1 so the frame always covers). */
export function cameraAt(move: CameraMove, p: number): { scale: number; x: number; y: number } {
  const e = p < 0 ? 0 : p > 1 ? 1 : p * p * (3 - 2 * p);
  switch (move) {
    case 'push': return { scale: 1.04 + 0.16 * e, x: 0, y: -0.02 * e };
    case 'pull': return { scale: 1.2 - 0.16 * e, x: 0, y: 0.02 * e };
    case 'panL': return { scale: 1.14, x: 0.05 - 0.1 * e, y: 0 };
    case 'panR': return { scale: 1.14, x: -0.05 + 0.1 * e, y: 0 };
    default: return { scale: 1, x: 0, y: 0 };
  }
}

/** Title card opacity inside a shot: fades in after 15 %, out before 85 %. */
export function titleAlpha(p: number): number {
  if (p < 0.12 || p > 0.9) return 0;
  if (p < 0.28) return (p - 0.12) / 0.16;
  if (p > 0.74) return (0.9 - p) / 0.16;
  return 1;
}

/** Best WebM (or MP4 on Safari) the browser can record, or null when none. */
export function pickRecorderType(isSupported: (t: string) => boolean): string | null {
  const types = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
  return types.find((t) => {
    try { return isSupported(t); } catch { return false; }
  }) ?? null;
}

export const fileExtension = (mime: string): 'webm' | 'mp4' => (mime.startsWith('video/mp4') ? 'mp4' : 'webm');

/** Moves shot `i` one place earlier (-1) or later (+1); returns a new array. */
export function moveShot<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = list.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

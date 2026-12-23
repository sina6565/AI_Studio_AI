/**
 * Visual identity of each SINA world for the cinematic landing.
 *
 * Every world owns a colour grade, a particle "weather", a typography motion
 * and a sound cue, so crossing from GAME into WEB feels like loading a new
 * level rather than scrolling to the next card. Pure data + maths: the canvas
 * (FxCanvas), the CSS (fx.css) and the HUD all read from here, and it is
 * unit-tested without a DOM.
 */
import type { WorldKey } from '../worlds';

export type ParticleKind = 'embers' | 'datarain' | 'filmdust' | 'waves' | 'bokeh' | 'voxels';
export type TitleMotion = 'forge' | 'glitch' | 'slate' | 'pulse' | 'bloom' | 'wire';

export interface WorldFx {
  /** Particle weather drawn by the FX canvas while the camera is inside the world. */
  particles: ParticleKind;
  /** How the world title assembles itself (see fx.css `.uw-motion-*`). */
  motion: TitleMotion;
  /** Colour grade laid over the painted scene: [shadow tint, highlight tint]. */
  grade: [string, string];
  /** Particle palette (2–3 colours). */
  palette: string[];
  /** HUD sector code, shown as "SECTOR 01 · GAME". Latin by design (a game readout). */
  sector: string;
  /** Sound cue fired when the camera enters the world (see sfx.ts). */
  cue: SfxCueName;
  /** Base particle count on a high-quality device (low tier halves it). */
  count: number;
}

export type SfxCueName =
  | 'intro-hit' | 'warp' | 'enter-forge' | 'enter-digital' | 'enter-cinema' | 'enter-sonic' | 'enter-soul' | 'enter-forma'
  | 'enter-section' | 'ui-select' | 'ui-hover'
  // v3 sound kit (sample-backed, see /sfx and docs/SOUND_DESIGN.md)
  | 'whoosh' | 'zoom-in' | 'transition' | 'chart' | 'hit' | 'engine' | 'servo' | 'success';

export const WORLD_FX: Record<WorldKey, WorldFx> = {
  game: {
    particles: 'embers', motion: 'forge', grade: ['#2a0b00', '#ffb347'], palette: ['#ff7a18', '#ffd36b', '#ff3d00'],
    sector: 'S-01', cue: 'enter-forge', count: 140,
  },
  web: {
    particles: 'datarain', motion: 'glitch', grade: ['#001a2e', '#7fe6ff'], palette: ['#38a8ff', '#8fe8ff', '#e6fbff'],
    sector: 'S-02', cue: 'enter-digital', count: 90,
  },
  video: {
    particles: 'filmdust', motion: 'slate', grade: ['#1d0700', '#ffcf8a'], palette: ['#ffc46b', '#ff5a3c', '#fff1d6'],
    sector: 'S-03', cue: 'enter-cinema', count: 110,
  },
  audio: {
    particles: 'waves', motion: 'pulse', grade: ['#12002a', '#e6a8ff'], palette: ['#b45cff', '#f0a8ff', '#6b2bff'],
    sector: 'S-04', cue: 'enter-sonic', count: 72,
  },
  character: {
    particles: 'bokeh', motion: 'bloom', grade: ['#2a0020', '#ffc2ec'], palette: ['#ff5fc1', '#9ff3ff', '#ffe0f4'],
    sector: 'S-05', cue: 'enter-soul', count: 70,
  },
  threeD: {
    particles: 'voxels', motion: 'wire', grade: ['#001428', '#b8f6ff'], palette: ['#3fb8ff', '#a8f4ff', '#ffffff'],
    sector: 'S-06', cue: 'enter-forma', count: 60,
  },
};

export type Quality = 'high' | 'low' | 'off';

export interface DeviceHints {
  reducedMotion: boolean;
  cores?: number;
  memoryGb?: number;
  saveData?: boolean;
  webdriver?: boolean;
}

/**
 * Picks the FX tier. Mirrors the existing performance knobs: low-end devices
 * (≤4 cores or ≤3 GB) and Data Saver get the light tier; reduced motion gets none.
 */
export function pickQuality(h: DeviceHints): Quality {
  if (h.reducedMotion) return 'off';
  if (h.saveData) return 'low';
  if ((h.cores ?? 8) <= 4 || (h.memoryGb ?? 8) <= 3) return 'low';
  return 'high';
}

/** Device pixel ratio cap for the FX canvas (phones 1.25, low-end 1). */
export function fxDpr(q: Quality, dpr: number): number {
  if (q === 'off') return 1;
  return Math.max(1, Math.min(dpr, q === 'low' ? 1 : 1.25));
}

/** Particle budget for a world at a quality tier. */
export function particleBudget(fx: WorldFx, q: Quality): number {
  if (q === 'off') return 0;
  return q === 'low' ? Math.round(fx.count * 0.45) : fx.count;
}

/**
 * Camera speed → warp intensity (0..1). `dk` is the change of log-zoom per
 * second and `dxy` the focus travel in R units per second.
 */
export function warpIntensity(dk: number, dxy: number): number {
  const v = Math.abs(dk) * 0.9 + Math.abs(dxy) * 0.35;
  return Math.max(0, Math.min(1, (v - 0.12) / 1.6));
}

/** Letterbox bar height (fraction of the viewport) for a warp intensity. */
export const letterbox = (warp: number): number => Math.min(0.1, Math.max(0, warp) * 0.1);

/** Two-digit sector index ("01".."06"). */
export const sectorNum = (i: number): string => String(i + 1).padStart(2, '0');

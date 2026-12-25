/**
 * Promo v2 visual language (owner, 2026-12-25): the official v2 promo films
 * (docs/promo/v2) are the reference look — deep-navy starfield, gold display
 * type, navy glass panels, a glass prompt pill with a gold arrow, and a
 * "building" readout under it: stage pills for games/3D, a "SINA is
 * building…" checklist for websites, a REC frame for video. Pure data here so
 * the web and the tests share one source.
 */
import type { SectionKey } from '../cinematic/sections/sections';

export type StripKind = 'stages' | 'checklist' | 'rec';

export interface StripDef {
  kind: StripKind;
  /** i18n keys under demoV2.stages / demoV2.checklist. */
  steps: readonly string[];
}

export const GAME_STAGES = ['wireframe', 'blockout', 'textured', 'playable'] as const;
export const WEB_CHECKLIST = ['layout', 'hero', 'copy', 'responsive', 'published'] as const;

const STRIPS: Partial<Record<SectionKey, StripDef>> = {
  game: { kind: 'stages', steps: GAME_STAGES },
  threeD: { kind: 'stages', steps: ['wireframe', 'blockout', 'textured', 'ready'] },
  web: { kind: 'checklist', steps: WEB_CHECKLIST },
  video: { kind: 'rec', steps: ['storyboard', 'keyframes', 'motion', 'cut'] },
  audio: { kind: 'stages', steps: ['compose', 'arrange', 'mix', 'master'] },
  character: { kind: 'stages', steps: ['sketch', 'model', 'texture', 'voice'] },
};

/** The building readout a studio page shows under its prompt pill (undefined: no strip). */
export function stripFor(section: SectionKey | string | undefined): StripDef | undefined {
  return section ? STRIPS[section as SectionKey] : undefined;
}

/** How long each stage stays lit before the next one (slow on purpose: "a bit less" than the film). */
export const STAGE_STEP_MS = 2600;

/** Stage index at elapsed `ms` for `n` stages: walks to the last one, holds it, then starts again. */
export function stageAt(ms: number, n: number, step = STAGE_STEP_MS): number {
  if (n <= 0) return 0;
  const cycle = n + 2; // two extra beats holding the final stage
  const k = Math.floor(Math.max(0, ms) / step) % cycle;
  return Math.min(k, n - 1);
}

/** mm:ss:ff REC readout for the video frame (24 fps). */
export function recClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms));
  const s = Math.floor(total / 1000);
  const ff = Math.floor(((total % 1000) / 1000) * 24);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}:${pad(ff)}`;
}

/** First prompt field of a studio page, the one the prompt pill hands focus to. */
export const PROMPT_FIELD_SELECTOR = [
  '.cs-body textarea', '.ws-main textarea', '.cs-body input[type="text"]', '.ws-main input[type="text"]',
].join(', ');

/** Home orbit (calmer than the film): one lap every 96 s, a flatter ring. */
export const HOME_ORBIT_LAP_SECONDS = 96;
export const HOME_ORBIT_TILT = 0.34;

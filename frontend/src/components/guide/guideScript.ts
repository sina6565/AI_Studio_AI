/**
 * What the SINA guide says and offers on each surface (original SINA code).
 * Pure so it can be tested: the component only plays the script.
 */

export type GuideChip = 'game' | 'web' | 'character' | 'threeD' | 'video' | 'audio';
export type GuideMood = 'idle' | 'talk' | 'wave' | 'think';

export const CHIP_ROUTES: Record<GuideChip, string> = {
  game: '/studio?type=game',
  web: '/website-builder',
  character: '/studio/character',
  threeD: '/studio/asset3d',
  video: '/studio/video',
  audio: '/studio/audio',
};

export const ALL_CHIPS: GuideChip[] = ['game', 'web', 'character', 'threeD', 'video', 'audio'];

export interface GuideScript {
  /** i18n keys under `guide.lines`, spoken in order; the last one is the question. */
  lines: string[];
  chips: GuideChip[];
  /** Never true since 2026-12-21: the guide stays docked until the visitor taps it. */
  autoOpen: boolean;
}

const WORLD_BY_PATH: Array<[RegExp, GuideChip]> = [
  [/^\/studio\/video/, 'video'],
  [/^\/studio\/audio/, 'audio'],
  [/^\/studio\/character/, 'character'],
  [/^\/studio\/(asset3d|3d)/, 'threeD'],
  [/^\/website-builder/, 'web'],
  [/^\/studio/, 'game'],
];

/** The world a path belongs to, if any. */
export function worldOfPath(pathname: string): GuideChip | null {
  for (const [re, chip] of WORLD_BY_PATH) if (re.test(pathname)) return chip;
  return null;
}

/** Surfaces where the guide stays out of the way entirely. */
/** Early-access forms and the coming-soon dialog: the guide never sits over them on phones. */
export const FORM_SELECTOR = '.lc-form, [data-testid="guest-gate"]';
export const PHONE_QUERY = '(max-width: 760px)';

/** True when any of the boxes is at least partly inside the viewport. */
export function anyOnScreen(rects: Array<Pick<DOMRect, 'top' | 'bottom' | 'width' | 'height'>>, viewportHeight: number): boolean {
  return rects.some((r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < viewportHeight);
}

export function guideHidden(pathname: string): boolean {
  return /^\/(play|login|signup)(\/|$)/.test(pathname);
}

export function guideScript(pathname: string): GuideScript {
  const world = worldOfPath(pathname);
  if (world) {
    return {
      lines: [`worlds.${world}.hello`, `worlds.${world}.tip`, 'askNext'],
      chips: ALL_CHIPS.filter((c) => c !== world),
      autoOpen: false,
    };
  }
  return {
    lines: ['greet', 'capability1', 'capability2', 'capability3', 'ask'],
    chips: ALL_CHIPS,
    autoOpen: false,
  };
}

/** Typewriter pacing: characters revealed per tick, a little faster for long lines. */
export function revealStep(length: number): number {
  return length > 90 ? 3 : length > 45 ? 2 : 1;
}

/** How long a fully shown line stays before the next (ms), by its length. */
export function holdMs(text: string): number {
  return Math.min(5200, 1600 + text.length * 38);
}

const SESSION_KEY = 'sina-guide-v1';

export function readGuideSession(storage: Pick<Storage, 'getItem'> | null): { greeted: boolean; closed: boolean } {
  try {
    const raw = storage?.getItem(SESSION_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return { greeted: Boolean(v.greeted), closed: Boolean(v.closed) };
  } catch {
    return { greeted: false, closed: false };
  }
}

export function writeGuideSession(storage: Pick<Storage, 'setItem'> | null, value: { greeted: boolean; closed: boolean }): void {
  try { storage?.setItem(SESSION_KEY, JSON.stringify(value)); } catch { /* private mode */ }
}

/**
 * The text for one script line, never empty: a missing or untranslated key
 * (i18next returns the key itself) falls back to the greeting.
 */
export function guideLine(key: string | undefined, tr: (k: string) => string, fallback: string): string {
  if (!key) return fallback;
  const v = tr(key);
  return v && v.trim() && v !== key && !v.endsWith(`.${key}`) && !v.startsWith('guide.') ? v : fallback;
}

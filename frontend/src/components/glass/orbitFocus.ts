/**
 * Home orbit → world entry (owner, 2026-12-21: "make the web home match the
 * mobile app"). Tapping a planet brings only that planet forward, slowly, to
 * the middle of the screen while the rest of the universe dims; the planet
 * then fades and the world opens with a matching entry transition.
 *
 * Same timing and easing as the mobile Home (mobile/src/screens/HomeScreen.tsx,
 * HOME_FOCUS_MS = 1600, bezier(.42, 0, .18, 1)). Pure helpers, for tests.
 */
import type { WorldKey } from '../cinematic/worlds';

/** The planet's slow push forward (ms). */
export const ORBIT_FOCUS_MS = 1600;
/** The planet fades out after it arrives, then the world opens (ms). */
export const ORBIT_FADE_MS = 380;
/** The world page's entry: the planet fills the screen and dissolves (ms). */
export const WORLD_ENTRY_MS = 950;
export const ORBIT_FOCUS_EASE = 'cubic-bezier(.42, 0, .18, 1)';

/** Router state the home hands to the world page it opens. */
export interface OrbitEnterState { orbitEnter: WorldKey }

export function isOrbitEnterState(v: unknown): v is OrbitEnterState {
  return !!v && typeof v === 'object' && typeof (v as { orbitEnter?: unknown }).orbitEnter === 'string';
}

export interface Rect { left: number; top: number; width: number; height: number }

/**
 * Where the tapped planet travels: from its place on the ring to the centre of
 * the viewport (a little above the middle, like the app), growing to `end` px.
 * Returned as a translate + scale for one compositor-only transform.
 */
export function focusTarget(from: Rect, vw: number, vh: number): { dx: number; dy: number; scale: number; end: number } {
  const end = Math.floor(Math.min(vw * 0.62, vh * 0.5, 460));
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  const d = Math.max(1, from.width);
  return { dx: vw / 2 - cx, dy: vh * 0.44 - cy, scale: end / d, end };
}

/** Total time from tap to navigation; 0 when motion is reduced (open at once). */
export function focusDuration(reduced: boolean): number {
  return reduced ? 0 : ORBIT_FOCUS_MS + ORBIT_FADE_MS;
}

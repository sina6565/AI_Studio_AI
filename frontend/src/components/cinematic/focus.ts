/**
 * Planet focus for the hero: which world is hovered and which one the visitor
 * picked. A tiny external store so the WebGL scene (reads every frame) and the
 * DOM (React, via useSyncExternalStore) share one source of truth.
 */

export interface FocusState {
  hovered: number;
  selected: number;
}

let state: FocusState = { hovered: -1, selected: -1 };
const listeners = new Set<() => void>();

export const focusStore = {
  get: (): FocusState => state,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  set(patch: Partial<FocusState>): void {
    const next = { ...state, ...patch };
    if (next.hovered === state.hovered && next.selected === state.selected) return;
    state = next;
    listeners.forEach((fn) => fn());
  },
  hover: (i: number): void => focusStore.set({ hovered: i }),
  unhover: (i: number): void => {
    if (state.hovered === i) focusStore.set({ hovered: -1 });
  },
  select: (i: number): void => focusStore.set({ selected: i }),
  clear: (): void => focusStore.set({ selected: -1 }),
  reset: (): void => {
    state = { hovered: -1, selected: -1 };
    listeners.forEach((fn) => fn());
  },
};

export type Vec3 = [number, number, number];

/**
 * Camera dolly towards a focused planet: stop `standoff` planet radii from the
 * planet, on the line back towards where the camera came from, and lift a touch
 * so the planet sits a little below centre (room for the title card).
 */
export function dollyTarget(planet: Vec3, from: Vec3, radius: number, standoff = 5.2): { pos: Vec3; look: Vec3 } {
  const dx = from[0] - planet[0];
  const dy = from[1] - planet[1];
  const dz = from[2] - planet[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const d = radius * standoff;
  return {
    pos: [planet[0] + (dx / len) * d, planet[1] + (dy / len) * d + radius * 0.6, planet[2] + (dz / len) * d],
    look: [planet[0], planet[1] + radius * 0.35, planet[2]],
  };
}

/** Hover / focus scale for a planet (1 at rest). */
export const planetFocusScale = (hovered: boolean, selected: boolean): number => (selected ? 1.18 : hovered ? 1.1 : 1);

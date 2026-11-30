import { create } from 'zustand';
import { INTRO } from './introTimeline';

/** Shared, render-loop-friendly state for the cinematic universe scene. */
interface UniverseStore {
  startedAt: number;
  instant: boolean;
  introDone: boolean;
  scrollProgress: number;
  activeWorld: number;
  /** Selected orbital world; drives the cinematic camera dive on web. */
  enteredWorld: number | null;
  begin: (instant: boolean) => void;
  skip: () => void;
  finishIntro: () => void;
  setScrollProgress: (value: number) => void;
  setActiveWorld: (index: number) => void;
  setEnteredWorld: (index: number | null) => void;
}

export const useUniverseStore = create<UniverseStore>((set, get) => ({
  startedAt: 0,
  instant: false,
  introDone: false,
  scrollProgress: 0,
  activeWorld: -1,
  enteredWorld: null,
  begin: (instant) => {
    if (get().startedAt) return;
    set({ startedAt: performance.now(), instant, introDone: instant });
  },
  skip: () => set({ instant: true, introDone: true }),
  finishIntro: () => {
    if (!get().introDone) set({ introDone: true });
  },
  setScrollProgress: (value) => set({ scrollProgress: value }),
  setActiveWorld: (index) => set({ activeWorld: index }),
  setEnteredWorld: (index) => set({ enteredWorld: index, activeWorld: index ?? -1 }),
}));

export function introTime(): number {
  const state = useUniverseStore.getState();
  if (!state.startedAt) return 0;
  if (state.instant) return INTRO.total + 1;
  return (performance.now() - state.startedAt) / 1000;
}

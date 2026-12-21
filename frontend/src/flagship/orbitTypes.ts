import type { MutableRefObject } from 'react';

/** One world as the WebGL universe draws it (colour, art, localised label). */
export interface OrbitWorld { key: string; color: string; planet: string; label: string; aria: string }

export interface OrbitUniverseProps {
  worlds: OrbitWorld[];
  core: string;
  emblem: string;
  sky: string;
  rtl: boolean;
  /** Scroll tour value 0…n (0 = overview), written by the page. */
  tourRef: MutableRefObject<number>;
  /** Pauses rendering while the hero is off screen. */
  active: boolean;
  /** Hero layout: how far (scene units) the overview frames the core away from the copy column. */
  heroShift: number;
  onReady: () => void;
  onHover: (index: number) => void;
  onFlyStart: (index: number) => void;
  onEnter: (index: number) => void;
  /** Filled by the scene: start the fly-in to a world (caption buttons, keyboard). */
  controlRef?: MutableRefObject<((index: number) => void) | null>;
}

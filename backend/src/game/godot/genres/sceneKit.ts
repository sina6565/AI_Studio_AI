/**
 * Small shared helpers for genre scene code: colour mixing, HUD label style,
 * corner anchors and touch-button boxes (anchors, so they follow any screen shape).
 */
import type { Props } from './types';

/** Mix two #RRGGBB colours (t = 0 → a, 1 → b), with an optional alpha (0..1). */
export function mixHex(a: string, b: string, t: number, alpha?: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const hex = pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
  return `#${hex}${alpha === undefined ? '' : Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
}

export const LABEL_STYLE: Props = {
  'theme_override_font_sizes/font_size': 30, 'theme_override_colors/font_color': { color: '#ffffff' },
  'theme_override_colors/font_outline_color': { color: '#000000' }, 'theme_override_constants/outline_size': 6,
};

/** A HUD label pinned to the top-left or top-right corner. */
export function hudCorner(side: 'left' | 'right', width: number, top = 56): Props {
  return side === 'left'
    ? { anchor_left: 0, anchor_right: 0, anchor_top: 0, anchor_bottom: 0, offset_left: 24, offset_right: 24 + width, offset_top: top, offset_bottom: top + 48, horizontal_alignment: 0 }
    : { anchor_left: 1, anchor_right: 1, anchor_top: 0, anchor_bottom: 0, offset_left: -24 - width, offset_right: -24, offset_top: top, offset_bottom: top + 48, horizontal_alignment: 2 };
}

/** Touch button box anchored to a bottom corner. x/y are offsets from that corner (y measured up). */
export function touchBox(corner: 'left' | 'right', x: number, y: number, size: number): Props {
  const top = { anchor_top: 1, anchor_bottom: 1, offset_top: -y - size, offset_bottom: -y };
  return corner === 'left'
    ? { anchor_left: 0, anchor_right: 0, offset_left: x, offset_right: x + size, ...top }
    : { anchor_left: 1, anchor_right: 1, offset_left: -x - size, offset_right: -x, ...top };
}

/** Seeded PRNG (LCG) in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Portrait viewport used by portrait genres (stretch "expand" keeps it filling any screen). */
export const PORTRAIT_SETTINGS = {
  'display/window/size/viewport_width': 720,
  'display/window/size/viewport_height': 1280,
  'display/window/stretch/mode': 'canvas_items',
  'display/window/stretch/aspect': 'expand',
} as const;

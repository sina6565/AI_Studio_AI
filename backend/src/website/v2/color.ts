/**
 * Colour maths for the design system: WCAG 2.x relative luminance and
 * contrast ratio, plus helpers that nudge a colour until it reaches a target
 * contrast. Used so every generated site (theme palettes and model-invented
 * palettes alike) meets WCAG AA for text by construction.
 */

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHex(value: string): boolean {
  return HEX.test(value);
}

function channels(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as [number, number, number];
}

function toHex(rgb: number[]): string {
  return '#' + rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('');
}

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => c / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function isDarkColor(hex: string): boolean {
  return isHex(hex) ? luminance(hex) < 0.35 : true;
}

/** Mix two colours in sRGB; weight is the share of `a` (0..1). */
export function mix(a: string, b: string, weight: number): string {
  const ca = channels(a);
  const cb = channels(b);
  return toHex(ca.map((c, i) => c * weight + cb[i] * (1 - weight)));
}

const INK_DARK = '#111111';
const INK_LIGHT = '#ffffff';

/** Near-black or white, whichever reads better on `background`. */
export function readableOn(background: string): string {
  if (!isHex(background)) return INK_LIGHT;
  return contrastRatio(INK_DARK, background) >= contrastRatio(INK_LIGHT, background) ? INK_DARK : INK_LIGHT;
}

/**
 * Move `foreground` towards black or white (whichever direction gains
 * contrast against `background`) in small steps until the ratio reaches
 * `target`. Returns the original colour when it already passes.
 */
export function ensureContrast(foreground: string, background: string, target = 4.5): string {
  if (!isHex(foreground) || !isHex(background)) return foreground;
  if (contrastRatio(foreground, background) >= target) return foreground;
  const toward = readableOn(background) === INK_DARK ? '#000000' : '#ffffff';
  for (let step = 1; step <= 20; step += 1) {
    const candidate = mix(foreground, toward, 1 - step * 0.05);
    if (contrastRatio(candidate, background) >= target) return candidate;
  }
  return toward;
}

/**
 * Same as ensureContrast, but must pass against every background listed.
 * Walks towards one ink (black or white, whichever has the better worst-case
 * contrast) so the backgrounds never pull in opposite directions; when the
 * target is unreachable it returns that ink, the best achievable colour.
 */
export function ensureContrastAll(foreground: string, backgrounds: string[], target = 4.5): string {
  if (!isHex(foreground) || !backgrounds.every(isHex)) return foreground;
  const worst = (colour: string) => Math.min(...backgrounds.map((background) => contrastRatio(colour, background)));
  if (worst(foreground) >= target) return foreground;
  const toward = worst('#000000') >= worst('#ffffff') ? '#000000' : '#ffffff';
  for (let step = 1; step <= 20; step += 1) {
    const candidate = mix(foreground, toward, 1 - step * 0.05);
    if (worst(candidate) >= target) return candidate;
  }
  return toward;
}

export interface ResolvedColors {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  /** Primary as a text/link colour (AA on background and surface). */
  primaryInk: string;
  /** Accent as a text colour (AA on background and surface). */
  accentInk: string;
  /** Secondary text (AA on background and surface). */
  muted: string;
  /** Filled button background (primary, adjusted so its label passes AA). */
  buttonBg: string;
  /** Label colour on filled buttons. */
  onButton: string;
  dark: boolean;
}

/** Derive every colour the design system paints text with, all AA (4.5:1) by construction. */
export function resolveColors(palette: { primary: string; accent: string; background: string; surface: string; text: string }): ResolvedColors {
  // A mid-tone page colour cannot carry AA body text in any ink, so push it
  // away from its ink until 7:1 is reachable (theme palettes already are).
  const ink = readableOn(palette.background);
  const background = ensureContrast(palette.background, ink, 7.2);
  // A surface on the other side of light/dark from the background (a model
  // mixing a dark page with white cards) cannot share one text colour, so
  // derive the surface from the background instead.
  const surface = ensureContrast(readableOn(palette.surface) === readableOn(background)
    ? palette.surface
    : mix(background, readableOn(background) === INK_DARK ? '#000000' : '#ffffff', 0.94), readableOn(background), 7.2);
  const surfaces = [background, surface];
  const text = ensureContrastAll(palette.text, surfaces, 7);
  const dark = isDarkColor(background);
  const muted = ensureContrastAll(mix(text, background, 0.72), surfaces, 4.6);
  const primaryInk = ensureContrastAll(palette.primary, surfaces, 4.6);
  const accentInk = ensureContrastAll(palette.accent, surfaces, 4.6);
  let buttonBg = palette.primary;
  let onButton = readableOn(buttonBg);
  if (contrastRatio(onButton, buttonBg) < 4.5) {
    buttonBg = ensureContrast(buttonBg, onButton, 4.6);
    onButton = readableOn(buttonBg);
  }
  return { primary: palette.primary, accent: palette.accent, background, surface, text, primaryInk, accentInk, muted, buttonBg, onButton, dark };
}

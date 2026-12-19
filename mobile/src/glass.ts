/**
 * SINA glass tokens for the app (landing v3 language, docs/design/LANDING_V3.md §7).
 * Real blur (expo-blur) only where it is cheap and allowed: iOS, with Reduce
 * Transparency off. Android and reduced transparency get a translucent fill with
 * the same hairline edge, top sheen and rim light, so the look stays consistent.
 */
export const glass = {
  blurIntensity: 38,
  /** Over the blur: a light frost. */
  fill: 'rgba(255, 255, 255, 0.06)',
  /** No blur available: a deeper translucent plate. */
  fillSolid: 'rgba(12, 16, 34, 0.86)',
  /** Tint laid over the blur so text keeps its contrast on bright art. */
  tint: 'rgba(8, 11, 26, 0.38)',
  edge: 'rgba(255, 255, 255, 0.16)',
  edgeTop: 'rgba(255, 255, 255, 0.42)',
  sheen: 'rgba(255, 255, 255, 0.045)',
  gold: 'rgba(255, 207, 122, 0.6)',
  goldGlow: '#FFB547',
  neon: 'rgba(127, 216, 255, 0.55)',
  radius: { panel: 24, card: 18, pill: 999 },
} as const;

export type GlassRim = 'gold' | 'neon' | 'plain' | string;

/** Border colour for a rim: gold / neon / plain hairline, or a world colour (hex). */
export function rimColor(rim: GlassRim): string {
  if (rim === 'gold') return glass.gold;
  if (rim === 'neon') return glass.neon;
  if (rim === 'plain') return glass.edge;
  return /^#[0-9a-f]{6}$/i.test(rim) ? `${rim}8C` : rim;
}

/** Whether a real backdrop blur should be drawn (pure, for tests). */
export function shouldBlur(os: string, reduceTransparency: boolean): boolean {
  return os === 'ios' && !reduceTransparency;
}

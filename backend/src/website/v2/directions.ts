import { WEBSITE_THEMES, SITE_TYPES, type WebsiteTheme } from './themes';

/**
 * Design-direction cards: before a build the user sees three distinct
 * looks (theme + hero layout) for their kind of site and can ask for
 * "another batch". Fully deterministic (no model call, no credits): the
 * batch number rotates through a ranked list for the site type, so batches
 * never repeat until every theme has been shown.
 */

export type SiteType = (typeof SITE_TYPES)[number];

/** Themes ranked by fit for each site type (every theme id appears exactly once after fill-in). */
const RANKING: Record<SiteType, string[]> = {
  business: ['minimal', 'ocean', 'aurora', 'nebula'],
  portfolio: ['minimal', 'nebula', 'aurora', 'sunset'],
  product: ['aurora', 'nebula', 'ocean', 'minimal'],
  restaurant: ['sunset', 'forest', 'minimal', 'ocean'],
  event: ['aurora', 'nebula', 'sunset', 'ocean'],
  personal: ['minimal', 'sunset', 'forest', 'aurora'],
  blog: ['minimal', 'sunset', 'forest', 'ocean'],
  other: ['nebula', 'aurora', 'minimal', 'ocean'],
};

export interface DesignDirection {
  theme: string;
  palette: WebsiteTheme['palette'];
  alt: WebsiteTheme['alt'];
  fontStyle: WebsiteTheme['fontStyle'];
  cardStyle: WebsiteTheme['cardStyle'];
  heroVariant: WebsiteTheme['heroVariant'];
  mood: string;
}

export interface DirectionBatch {
  batch: number;
  totalBatches: number;
  directions: DesignDirection[];
}

export const DIRECTIONS_PER_BATCH = 3;

export function rankedThemes(siteType: string): string[] {
  const first = RANKING[(SITE_TYPES as readonly string[]).includes(siteType) ? (siteType as SiteType) : 'other'];
  const rest = Object.keys(WEBSITE_THEMES).filter((id) => !first.includes(id));
  return [...first.filter((id) => WEBSITE_THEMES[id]), ...rest];
}

export function designDirections(siteType: string, batch = 0): DirectionBatch {
  const order = rankedThemes(siteType);
  const totalBatches = Math.ceil(order.length / DIRECTIONS_PER_BATCH);
  const n = ((Math.floor(batch) % totalBatches) + totalBatches) % totalBatches;
  const picked: string[] = [];
  for (let i = 0; i < DIRECTIONS_PER_BATCH; i += 1) picked.push(order[(n * DIRECTIONS_PER_BATCH + i) % order.length]);
  const directions = picked.map((id) => {
    const t = WEBSITE_THEMES[id];
    return { theme: t.id, palette: t.palette, alt: t.alt, fontStyle: t.fontStyle, cardStyle: t.cardStyle, heroVariant: t.heroVariant, mood: t.mood };
  });
  return { batch: n, totalBatches, directions };
}

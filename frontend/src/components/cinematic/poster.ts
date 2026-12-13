/**
 * Static posters of the hero scene, rendered from CosmosScene itself
 * (tools/render-cosmos-posters.mjs), shown until the WebGL scene has drawn its
 * first frames. They are also the LCP image: index.html paints the same file
 * before any JavaScript runs.
 *
 * Wide screens push the planet system away from the sign-in panel, which sits
 * on the opposite side in Persian (RTL), so there is one desktop poster per
 * direction and one portrait poster.
 */
export const POSTERS = {
  mobile: '/brand/poster/cosmos-portrait.webp',
  en: '/brand/poster/cosmos-wide-en.webp',
  fa: '/brand/poster/cosmos-wide-fa.webp',
} as const;

/** Narrow breakpoint shared with the landing (max-width: 899px). */
export const NARROW_QUERY = '(max-width: 899px)';

export function posterFor(narrow: boolean, fa: boolean): string {
  if (narrow) return POSTERS.mobile;
  return fa ? POSTERS.fa : POSTERS.en;
}

/** Id of the poster index.html paints before React mounts. */
export const BOOT_POSTER_ID = 'boot-poster';

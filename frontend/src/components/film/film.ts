/**
 * The demo film (owner, 2026-12-21: "why isn't the promo film in the demo?").
 * Persian: the owner's official vertical promo v2 (67 s). English: the v1
 * English vertical promo (docs/promo/sina-promo-en-vertical.mp4, 57 s) until an
 * English v2 exists. Both re-encoded for the web: 720×1280 H.264, ≤ 6 MB, with a
 * poster frame. Muted looping preview; sound only on a tap.
 */
import { publicUrl } from '../../launch/campaign';

export interface FilmSource { mp4: string; poster: string; lang: 'en' | 'fa' }

export function filmFor(language: string | undefined): FilmSource {
  const lang = language?.startsWith('fa') ? 'fa' : 'en';
  return {
    lang,
    mp4: publicUrl(`/brand/film/sina-film-${lang}-720.mp4`),
    poster: publicUrl(`/brand/film/sina-film-${lang}.webp`),
  };
}

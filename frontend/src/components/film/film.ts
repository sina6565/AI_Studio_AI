/**
 * The demo film (owner, 2026-12-21: "why isn't the promo film in the demo?").
 * Since 2026-12-25 both languages play the owner's official promo v2:
 * English the 16:9 film (63 s), Persian the vertical film (67 s). Web
 * encodes (H.264 720p faststart + VP9 WebM, poster frame) live in
 * public/brand/; the full-quality masters in docs/promo/v2/. Muted looping
 * preview; sound only on a tap.
 */
import { publicUrl } from '../../launch/campaign';
import { BRAND } from '../../brand/logo';

export interface FilmSource { mp4: string; webm: string; poster: string; lang: 'en' | 'fa'; wide: boolean }

export function filmFor(language: string | undefined): FilmSource {
  const lang = language?.startsWith('fa') ? 'fa' : 'en';
  const v2 = BRAND.promoV2[lang];
  return {
    lang,
    mp4: publicUrl(v2.mp4),
    webm: publicUrl(v2.webm),
    poster: publicUrl(v2.poster),
    wide: lang === 'en',
  };
}

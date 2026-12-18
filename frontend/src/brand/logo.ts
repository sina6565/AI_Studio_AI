/**
 * SINA AI STUDIO brand assets — the single place the logo is chosen.
 *
 * Official main logo (owner, 2026-12-14): the black-chrome "S" with a gold
 * glow, with the "SINA AI STUDIO" + Safarpour wordmark, taken from the
 * official promo, with the gold film reel (film-strip ring) at the centre of
 * the S (owner, 2026-12-15; reel drawn by tools/brand/film_reel.py so it can
 * be re-applied to a new master). The detailed blue S (gamepad + brain) appears only inside
 * the promo video itself. To swap the logo, replace the files under
 * /public/brand/logo/ (same names) or point these paths elsewhere.
 */
export const BRAND = {
  name: 'SINA AI STUDIO',
  /** Square-ish mark, transparent WebP. */
  mark: '/brand/logo/sina-mark-512.webp',
  markSmall: '/brand/logo/sina-mark-256.webp',
  /** Intrinsic aspect of the mark (width / height). */
  markAspect: 466 / 512,
  /** Vertical lockup: S + SINA + AI STUDIO + Safarpour signature. */
  lockup: '/brand/logo/sina-lockup.webp',
  lockupAspect: 474 / 640,
  /** Official promo (12 s logo film), H.264 + WebM, with a still poster. */
  promoMp4: '/brand/sina-promo.mp4',
  promoWebm: '/brand/sina-promo.webm',
  promoPoster: '/brand/promo-poster.webp',
  /**
   * Official opening title film (owner, 2026-12-18): the 12 s cinematic logo
   * intro, transcoded from the owner's 1080p master (master not committed).
   * 16:9 720p H.264 + VP9, and a 720×1280 vertical cut for phones.
   */
  intro: { mp4: '/brand/intro/sina-intro-720.mp4', webm: '/brand/intro/sina-intro-720.webm' },
  introVertical: { mp4: '/brand/intro/sina-intro-vertical.mp4', webm: '' },
  introPoster: '/brand/intro/sina-intro-poster.webp',
  introPosterVertical: '/brand/intro/sina-intro-poster-vertical.webp',
  /**
   * Hero (v3): the glossy black-chrome S lifted from the intro film's end
   * frame (no film reel), and the gold film strip of the old core without
   * its planet.
   */
  chromeS: '/brand/universe/chrome-s.webp',
  chromeSSmall: '/brand/universe/chrome-s-sm.webp',
  filmstrip: '/brand/universe/filmstrip.webp',
  filmstripSmall: '/brand/universe/filmstrip-sm.webp',
} as const;

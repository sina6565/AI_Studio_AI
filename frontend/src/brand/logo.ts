/**
 * SINA AI STUDIO brand assets — the single place the logo is chosen.
 *
 * Official main logo (owner, 2026-12-14): the black-chrome "S" with a gold
 * glow, with the "SINA AI STUDIO" + Safarpour wordmark, taken from the
 * official promo, with the gold film reel (film-strip ring) at the centre of
 * the S (owner, 2026-12-15; reel drawn by tools/brand/film_reel.py so it can
 * be re-applied to a new master). The detailed blue S (gamepad + brain) appears only inside
 * the promo intro (BRAND.promoBlueS). To swap the logo, replace the files under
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
   * Official promo films v2 (owner, 2026-12-25) — the reference look of the
   * site. English 16:9 and Persian 9:16, re-encoded for the web (H.264 720p
   * faststart + VP9 WebM); full-quality masters in docs/promo/v2/.
   */
  promoV2: {
    en: { mp4: '/brand/sina-promo-v2-en.mp4', webm: '/brand/sina-promo-v2-en.webm', poster: '/brand/sina-promo-v2-en-poster.webp', aspect: '16 / 9' },
    fa: { mp4: '/brand/sina-promo-v2-fa-vertical.mp4', webm: '/brand/sina-promo-v2-fa-vertical.webm', poster: '/brand/sina-promo-v2-fa-vertical-poster.webp', aspect: '9 / 16' },
  },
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
   * Hero core (owner, 2026-12-18): the golden core planet is back at the
   * centre, with the SINA "S" emblem sitting on it. Owner, 2026-12-19: the
   * central S is the OFFICIAL black-chrome S with the gold film reel (same
   * files as `mark`), not the blue gamepad S.
   */
  corePlanet: '/brand/hero/core-planet.webp',
  corePlanetSmall: '/brand/hero/core-planet-sm.webp',
  sEmblem: '/brand/logo/sina-mark-512.webp',
  sEmblemSmall: '/brand/logo/sina-mark-256.webp',
  /** Intrinsic widths of sEmblemSmall / sEmblem, for srcSet. */
  sEmblemWidths: [233, 466] as const,
  /**
   * The blue/chrome S (gamepad, play, circuit brain) from the promo end card.
   * Kept ONLY for the promo intro; never use it as the site's main logo.
   */
  promoBlueS: '/brand/hero/s-emblem.webp',
  promoBlueSSmall: '/brand/hero/s-emblem-sm.webp',
} as const;

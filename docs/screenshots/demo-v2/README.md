# Promo v2 restyle — before / after (2026-12-25)

Reference look: the owner's official promo films v2 (`docs/promo/v2/`).
Production build (`vite build`) served locally, Chromium (Playwright), campaign mode,
viewport only (not full page). Desktop 1440×900, mobile 390×844 @2x, English and Persian.

| Page | Route | Before | After |
| --- | --- | --- | --- |
| Home | `/` | `before/before-home-*` | `after/after-home-*` |
| 3D game lab | `/studio/3d` | `before/before-game-*` | `after/after-game-*` |
| Website builder | `/website-builder` | `before/before-web-*` | `after/after-web-*` |
| Video world | `/studio/video` | `before/before-video-*` | `after/after-video-*` |
| Character world | `/studio/character` | `before/before-character-*` | `after/after-character-*` |
| About (site page) | `/about` | `before/before-about-*` | `after/after-about-*` |

Extra (after only):

- `after/after-home-film-*` — "Watch the 60-second film" on the home: English plays the 16:9 v2 film
  in a wide frame, Persian the vertical v2 film in the phone frame.
- `after/after-home-reduced-motion-*` — `prefers-reduced-motion: reduce`: the ring stands still,
  stages show their finished state, no halo/twinkle animation.

File names: `<before|after>-<page>-<desktop-1440|mobile-390>-<en|fa>.jpg`.

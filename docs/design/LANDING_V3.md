# Landing v3 — "Glass Universe" design spec

Owner direction (2026-12-18): the website homepage is the flagship. It must read
as a composed, first-class product page — AAA game-site atmosphere with the
restraint of a premium product site — built on glassmorphism. Mobile gets the
same glass language within its performance budget.

Route: `/` → `pages/GlassLanding.tsx`. The previous scroll-flight landing stays
reachable at `/journey` ("Fly through the universe") so nothing is lost.

## 1. What the references do (and what we take)

| Reference | Pattern we take |
|---|---|
| Riot (League / Valorant) | One full-bleed key-art hero, one message, one primary CTA; heavy typographic display face; sections separated by strong art changes, not boxes. |
| Blizzard | Cinematic depth: foreground / midground / background layers that move at different speeds; gold rim light on premium UI. |
| HoYoverse (Genshin / HSR) | Each world/character has its own colour identity; glass "cards" over painted art; generous motion on hover. |
| Apple | Composure: big type, lots of air, one idea per section, scroll-driven reveals, never two competing focal points. |
| Linear / Vercel | Precise 12-col grid, hairline gradient borders, subtle noise, glow that follows the pointer, product shown "live" rather than described. |

Rules that follow: one focal point per viewport; art lives *behind* glass,
never beside a plain box; every colour on the page comes from a world or the
gold brand; motion explains (build, guide, reveal) instead of decorating.

## 2. Grid

- Desktop: 12 columns, max content width 1240 px (1440) / 1360 px (≥1800),
  gutter 24 px, side margin `clamp(20px, 5vw, 80px)`.
- Hero: copy columns 1–6, sign-in glass columns 9–12; the orbit system is a
  full-bleed layer centred between them, so planets pass *behind* the panel
  (the frosted glass shows them refracted).
- Tablet (≤1100): single column, panel under the copy. Phone (≤600): 4 columns,
  20 px margins, panel as a bottom sheet behind the "Start creating" button.
- Vertical rhythm: section padding `clamp(96px, 12vh, 160px)`; 8 px baseline.

## 3. Type scale (all OFL, already in the repo via @fontsource)

| Token | Latin | Persian | Size |
|---|---|---|---|
| display | Orbitron 800, +0.02em, uppercase | Vazirmatn 900 | `clamp(40px, 5.2vw, 84px)` / 1.02 |
| h2 | Orbitron 800 | Vazirmatn 900 | `clamp(30px, 3.4vw, 52px)` / 1.08 |
| h3 | Space Grotesk 600 | Vazirmatn 700 | 22–26 px |
| eyebrow | Space Grotesk 600, 0.22em, uppercase | Vazirmatn 700, 0 tracking | 12–13 px |
| body-l | Space Grotesk 400 | Vazirmatn 400, line-height 1.9 | 18–20 px / 1.6 |
| body | Space Grotesk 400 | Vazirmatn 400 | 15–16 px / 1.6 |

Persian never gets letter-spacing or uppercase transforms; it sits ~6 % larger
for equal optical size.

## 4. Glass tokens (`components/glass/glass.css`)

```
--g-blur: 22px            --g-blur-lo: 10px (mobile / low tier)
--g-sat: 165%             frosted fill: 135° rgba(255,255,255,.10) → .025
--g-tint: per-world rgba  (card fill picks up its world colour at 8–14 %)
--g-border: 1 px gradient hairline (masked ::before):
            top-left white .55 → .08 → world/gold .45 at bottom-right
--g-rim: gold #ffcf7a / neon per world, 0 0 0 1px + outer 0 0 40px at 18 %
--g-hi: specular highlight — radial at (--mx,--my) following the pointer,
        white .18 → 0 over 260 px (refraction-like sheen)
--g-noise: 2 % SVG feTurbulence grain overlay (inline data-URI, 1 KB)
--g-shadow: 0 1px 0 rgba(255,255,255,.12) inset,
            0 30px 60px -20px rgba(0,0,0,.65), 0 10px 24px -12px rgba(0,0,0,.5)
--g-radius: 28 px panels, 20 px cards, 999 px pills
```

Depth = three planes: art (blurred by the glass), glass (fill + hairline +
noise), content (lifted by `translateZ` on tilt). Fallback when
`backdrop-filter` is unsupported or the device is low-tier: an opaque
`rgba(14,18,38,.82)` fill with the same hairline and rim (no blur).

## 5. Motion language

- Easing: `cubic-bezier(.2,.8,.2,1)` (out-expo-ish) for reveals, 600–900 ms,
  stagger 70 ms; springs only on pointer tilt (damped in rAF).
- Scroll-driven: one IntersectionObserver adds `data-in` to sections (reveal),
  one rAF loop writes a few CSS variables (`--p` hero progress) — transform and
  opacity only, so it stays on the compositor (60 fps).
- Hero: planets orbit slowly (one lap ≈ 90 s) on a tilted ellipse; back planets
  are smaller, dimmer and slightly blurred (depth of field); pointer parallax on
  three layers (bg 6 px, orbit 14 px, emblem 22 px).
- Cards: 3D tilt ≤ 8°, planet art lifts `translateZ(60px)`, specular sheen
  follows the pointer; touch devices skip tilt.
- Guide: SINA (the robot) floats next to the "How it works" steps and changes
  mood/line as each step becomes active.
- `prefers-reduced-motion`: no orbit, no tilt, no parallax, reveals are instant.
  Low tier (≤4 cores / ≤4 GB / Save-Data): blur drops to `--g-blur-lo`, no
  orbit animation, noise off.

## 6. Section list

1. **Title sequence** — the official intro film (once per session, skippable,
   never with reduced motion).
2. **Glass navigation** — floating pill: brand, Worlds, How it works, Live
   demo, Pricing, Earn credits; sound, language; burger on phones. No Login in
   the bar (owner decision v3).
3. **Hero** — eyebrow, display headline, sub, CTAs (Start creating · Watch
   promo · Fly through the universe), trust chips; the golden core planet with
   the SINA S emblem standing on it + six worlds orbit; redesigned glass
   sign-in panel. No film strips / negatives anywhere in the hero (owner,
   2026-12-18).
4. **Worlds showcase** — six interactive glass cards, each in its world's
   identity (scene art, planet lifting out on tilt, colour rim, Plus badge).
5. **How it works** — four steps with the robot guide.
6. **Live demo strip** — a website assembling itself in a glass browser and
   the in-engine game reel in a glass console.
7. **Plus & Earn credits** — Free / Plus / Earn glass pricing (no prices
   are invented: the page links to the live Plus checkout).
8. **Showcase** — what each world produces + the founder's line (real quote;
   no fabricated testimonials until real users give them).
9. **Founder access CTA + footer.**

## 7. Mobile (Expo app)

Shared tokens in `mobile/src/theme/glass.ts`. `GlassView` uses `expo-blur`
(MIT) on iOS; Android and Reduce Motion / low-power fall back to a translucent
fill + hairline + rim (Android blur is costly on mid-range GPUs). Applied to
Welcome, Home and World screens.

## 8. Assets & licences

All art is the project's own (painted universe set under
`public/brand/universe/`, already in the repo). Fonts: Orbitron, Space Grotesk,
Vazirmatn (SIL OFL 1.1). Noise is generated inline (SVG feTurbulence). No new
third-party images or paid libraries.

## 9. Status (branch `feat/landing-glass-v3`)

Built:

- `frontend/src/pages/GlassLanding.tsx` + `.css` — the new homepage at `/`
  (also the GitHub Pages demo home). The scroll flight stays at `/journey`
  (`CinematicLanding`), the first landing at `/classic`.
- `frontend/src/components/glass/` — `glass.css` (tokens), `GlassOrbit`
  (hero emblem + six orbiting worlds, depth of field, RTL mirror),
  `GlassAuthPanel` (redesigned sign-in), `WorldCards` (tilt / sheen / parallax),
  `HowItWorks` (SINA robot guide), `LiveDemo` (website assembling + live game
  reel), `Pricing`, `Showcase`, `hooks.ts` (reveal, tilt, device tier),
  `orbit.ts` (pure maths, unit-tested).
- Copy: `glass.*` keys in `i18n/locales/en.json` and `fa.json`.
- `index.html` preloads the hero core: `/brand/hero/core-planet.webp` (the
  golden planet, film strip removed) and `/brand/hero/s-emblem.webp` (the
  blue/chrome S from the promo end card, cut clean with no film strip), each
  with a small variant via `imagesrcset`. The same pair is the core of the
  `/journey` stage.
- Mobile: `mobile/src/glass.ts`, `mobile/src/components/GlassView.tsx`
  (expo-blur 58.0.7, MIT) on Welcome (CTA panel + world tiles), Home
  (prompt + welcome panels) and World (builder / queued panels).

No new images were generated: the existing painted universe set covered the
hero and the worlds, so `generate_image` was not used.

Screenshots: `docs/screenshots/landing-glass-v3/` —
`{desktop-1440,desktop-1920,mobile-390}-{en,fa}-{top,worlds,how,demo,pricing,showcase,founder}.jpg`
(Playwright, dev server, `hardwareConcurrency` reported as 8 so the high tier
renders; the CI box has 2 cores, which the page itself treats as low tier).

Known follow-ups:

- Testimonials: there are no real user quotes yet, so the section shows the
  founder's own line and what each world produces. Add real quotes when the
  first creators give permission — never invented ones.
- Pricing shows no amounts on purpose; it links to the live Plus checkout.
- Lighthouse / LCP for the new page has not been re-measured on this branch
  (`scripts/measure-landing-lcp.mjs` still targets the same `/`).

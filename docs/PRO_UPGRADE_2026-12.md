# Pro upgrade — entry, home, sections, motion (2026-12-25)

Owner's brief (2026-12-24/25): an app-store-grade, cinematic look; "AAA" orchestral entry music;
each section with its own sound and hero visual in the style of the two reference mockups (dark
navy/black, gold accents, conductor hero, glowing section cards); a moving film-strip visual for
the Video section with an original armoured police character; polished motion; the website's
first page equal to the app's Home, with planets you zoom into.

## Entry

| | Web | Mobile |
|---|---|---|
| Where | `/`, once per browser session (`sessionStorage['sina-entry-v1']`) | every launch, before Home |
| Code | `frontend/src/entry/EntrySplash.tsx` + `entry.css` | `mobile/src/components/EntrySplash.tsx` |
| Music | "Enter with sound" starts the 12 s score in sync | starts with the reveal when sound is already on, else "Enter with sound" |
| Exit | Skip, Esc / Enter / Space, click, or the timer (9 s muted, 11.2 s with score) | Skip, tap, or the timer |
| Reduced motion | still logo card, 1.4 s, no sound | same |

The owner's logo film (`IntroFilm`) is unchanged and still opens `/journey` and `/glass`; it now
uses the orchestral score when "Sound on" is pressed.

## Home ("/") = the mobile Home

`/` renders `cosmos/UniversePage` with `home`: logo bar (sound, Plus, sign in, EN | فارسی), the
glowing SINA core with seven planets, one idea box, then the seven section cards, the conductor
key art and the VIDEO world's moving hero. **Planet zoom is the way into every section**: a
planet, a card or an idea all dive into `/world/:key` (only that world's content); Back zooms out
to `/`. Chat opens the SINA guide.

- The calm studio home (PR #266) moved to `/studio-home`; `/journey` (scroll film, PR #244),
  `/universe`, `/glass`, `/classic` are unchanged.
- Monetization unchanged: studios are still behind `StudioGate` / `PlusGate`; in campaign mode
  the idea box opens the early-access dialog like the old home; `/plus` is linked from the bar.

## Sections

`frontend/src/pro/sections.ts` / `mobile/src/proSections.ts`: Chat, Image, Video, 3D, Game,
Music, Web — art in `/brand/sections/`, colour, orchestral cue (`section-<id>.mp3`), destination.
World pages show the section badge; the VIDEO world shows `VideoHero`.

## Video hero ("Iron Warden")

Web `frontend/src/pro/VideoHero.tsx`, mobile `mobile/src/components/VideoHero.tsx`: night-city
plate (slow pan, pointer parallax) → tilted film strip of SINA's keyframes scrolling endlessly →
Iron Warden breathing with a slow camera push → muzzle flash and sparks (canvas on web, Animated
on mobile) → light sweep, letterbox, REC readout. Runs only on screen; still under reduced motion.
Iron Warden is an original character (see SOUND_DESIGN.md §art).

## Motion

`frontend/src/motion/` (tokens + helpers) and `mobile/src/motion.ts`: one pair of springs
(snappy 260/20, soft 170/26) generated from real spring maths, staggered reveals (70 ms, capped),
press squash, hover lift, route entry (`.m-route`, also on every app-shell page), View-Transition
spring morphs. Everything becomes a short fade with `prefers-reduced-motion` / reduce motion.

## Sign-in / sign-up

Web `pages/Auth.tsx` and mobile `screens/AuthScreen.tsx` restyled (glass card, gold primary,
cinematic background, gold light sweep). Auth logic untouched: email, phone OTP, and on the web
Google when the server has a client id (mobile has no Google sign-in today).

## Tests

- Web: `src/pro/ProHome.test.tsx` (home, entry, sections, cues, springs, sparks, score),
  `src/cosmos/CosmosPages.test.tsx` (Back returns to `/`, video hero), studio-home E2E now opens
  `/studio-home` and checks the new `/`.
- Mobile: `src/__tests__/pro.test.tsx` (entry, section rail, video hero, cues, copy parity).

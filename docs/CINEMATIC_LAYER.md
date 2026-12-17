# Cinematic layer — architecture and licences

Status: 2026-12-17 (cinematic sections v2). Goal set by the owner: every part
of SINA AI STUDIO, web and mobile, should feel like a video-game world, each
section with its own look, using only free / open-licensed resources.

## 1. Identity model

Everything cinematic reads one small data model, so a section's colour, HUD
code, weather and sound always agree.

- **Worlds** (landing + world studios): `frontend/src/components/cinematic/worlds.ts`
  (order, colours, art, routes, Plus flag) and `fx/worldFx.ts` (sector code
  S-01…S-06, particle weather, title motion, colour grade, sound cue).
- **App sections** (v2): `frontend/src/components/cinematic/sections/sections.ts`.

| Sector | Section | Routes | Colour | Weather | Hero decoration |
|---|---|---|---|---|---|
| S-00 | Command Deck | `/dashboard` | gold `#f5b83d` | gold dust | SINA core + orbit rings |
| S-07 | Creation Lab | `/studio` | violet `#a78bfa` | bokeh | energy orb + rings |
| S-08 | Archive | `/projects` | teal `#2fe0d0` | voxels | holo floor grid + cubes |
| S-09 | Mission Control | `/jobs` | amber `#ffab3d` | data rain | radar sweep + blip |
| S-AL | Airlock | `/login` | blue `#4fc3ff` | sound waves | HUD scanner frame |
| S-PX | The Vault | `/plus`, `/pricing` | gold + violet | bokeh | SINA core |
| S-RW | Reward Hall | `/earn-credits` | green `#5fe08a` | embers | (v1 page) |
| S-01…S-06 | the six worlds | `/studio?type=game`, `/website-builder`, `/studio/video`, `/studio/audio`, `/studio/character`, `/studio/asset3d`, `/studio/3d`, `/play/:id` | world colour | world weather | painted world scene + planet |

`sectionForPath(pathname, search)` maps a route to its section;
`sectionVars()` exposes `--sc` (colour), `--sa` (accent), `--g0`/`--g1`
(colour grade) to CSS.

Mobile mirrors this in `mobile/src/sections.ts` (same codes and colours) and
`mobile/src/worldFx.ts`.

## 2. Web building blocks (`frontend/src/components/cinematic/sections/`)

| Piece | File | What it does |
|---|---|---|
| Section gate | `SectionGate.tsx` | Page transition, mounted once in `AppShell` (and on the Auth page). On a section change: letterbox closes, an iris opens in the new colour, the sector code + section name flash, a scan line passes, the page settles out of a blur/zoom. ~1 s, pointer-transparent, never unmounts the page (state survives e.g. Studio type switches), skipped for reduced motion. Fires the section's sound cue. |
| Ambient weather | `AmbientFx.tsx` | The section's particle weather behind the page, using the landing's systems from `fx/weather.ts` at lower density. DPR-capped, paused when hidden, off for reduced motion, a no-op without canvas. |
| Level-card hero | `SectionHero.tsx` | HUD corner brackets, sector readout with ONLINE beacon, title that assembles (clip + blur), lead, stat chips, actions. Worlds use their painted scene + planet; app sections grade the universe backdrop (`bg-wide.webp`) in their colour and add a CSS decoration. |
| Cinematic loader | `CineLoader.tsx` | Replaces spinners / progress strips: spinning reticle, sector readout, readable status text and a 14-segment energy bar (sweeps, or lights real progress). `page`, `block`, `inline` variants; `role="status"`. Also the route-chunk Suspense fallback in `App.tsx`. |
| Section wrapper | `CinematicSection.tsx` | Ambient weather + vignette + hero + a nested MUI theme (`cineTheme.ts`). Wrapping an MUI page in it is the restyle; page logic is untouched. Also exports `GamePanel` for non-MUI markup. |
| Game-menu skin | `cineTheme.ts` | MUI overrides per section: bevelled `Paper` with a lit edge, angular buttons, segmented `LinearProgress`, HUD table heads, bevelled chips/alerts, glowing toggle buttons and inputs. Keeps the outer theme's direction (RTL) and fonts. |
| Styles | `sections.css` | Hero, panels (`.gp`), command buttons (`.cmd`), loader, gate, archive cards, responsive telemetry table, shell tint per section. Logical properties only. |

World studios (`components/worlds/WorldParts.tsx`) use the same hero, weather
and loader; `StudioPanel` became a game-menu panel with a step code.

The landing (`CinematicLanding.tsx`) keeps its own v1 stack (UniverseStage,
FxCanvas, Hud, TitleSequence). `fx/weather.ts` was extracted from FxCanvas in
v2 so both share one implementation.

## 3. Mobile building blocks (`mobile/src/components/SectionKit.tsx`)

- `SectionScreen`: cosmos backdrop tinted in the section colour, the section's
  weather (`SectionAtmosphere.tsx`), and an entry gate (iris ring + sector code)
  that replays every time the screen gains focus (tab switch). Uses
  `NavigationContext` so it also renders outside a navigator (tests).
- `SectionHero`, `GamePanel`, `CommandButton`, `HudCorners`, `SectorCode`,
  `CineLoader` (reticle + segmented energy bar, `accessibilityRole="progressbar"`).
- Restyled screens: Dashboard (Command Deck with world select), Studio
  (Creation Lab; GAME world identity when the game type is picked), Projects
  (Archive), Jobs (Mission Control with energy bars), Auth (Airlock).
- `WelcomeScreen` is wired as a once-per-install title sequence
  (`firstRun.ts`, AsyncStorage key `@sina-ai-studio/welcome-seen`): "SINA
  PRESENTS" between letterbox bars, then the core and six planets rise in;
  Enter / Skip go to Home, "Create an account" goes to sign-up.

## 4. Accessibility and performance rules

- Every decorative layer is `aria-hidden` / `importantForAccessibility="no-hide-descendants"`
  and ignores the pointer.
- `prefers-reduced-motion` (web) and the system Reduce Motion setting (mobile)
  switch off the gate, weather and title animations; content is shown at rest.
- Loaders announce text ("Loading sector…", "Connecting to mission control…"),
  never a bare spinner.
- Latin HUD codes (`S-09 · MISSION CONTROL`) are marked `dir="ltr"`; readable
  titles are translated (EN + FA, `cineUi.*` on web, `cine.*` on mobile).
- No new network requests: all art already ships with the app; effects are
  CSS / Canvas 2D / Animated.

## 5. Licences

| Resource | Licence / origin |
|---|---|
| Painted universe art (`frontend/public/brand/universe/*`, `mobile/assets/cosmos/*`) | project brand art already in the repo; author/licence not recorded in the repo — owner to record in `OWNERSHIP.md`. v2 adds no new images. |
| Fonts Orbitron, Space Grotesk, Vazirmatn (`@fontsource/*`) | SIL Open Font License 1.1, self-hosted |
| Particle systems, HUD, gate, loaders, decorations | written for this project (CSS, Canvas 2D, React Native Animated) |
| Sound cues | synthesised at runtime with WebAudio oscillators/noise (`fx/sfx.ts`); no audio samples; off by default |
| Libraries used | React, MUI (MIT), React Router (MIT), React Native / Expo (MIT), react-i18next (MIT) |

## 6. Screenshots

`docs/screenshots/cinematic-sections-v2/`: every restyled web page at
desktop 1440 and mobile 390, English and Persian, plus a frozen frame of the
section gate (`*-transition-into-jobs.jpg`). Taken with Playwright against the
production build and a mocked API (Plus plan, sample jobs and projects).
Mobile app screens are covered by tests only; the repo has no
react-native-web setup to screenshot them.

# Cinematic landing — planets and worlds

Updated 2026-12-17. This page replaces an older description of procedural
GLSL planets (`components/cinematic/scene`, `CosmosScene.tsx`): that scene is
gone. The current landing and the app sections use **painted artwork plus
procedural 2D effects**; there is no WebGL on `/`.

## What draws the planets now

| Layer | Where | How |
|---|---|---|
| Six illustrated planets + the SINA core | `frontend/public/brand/universe/planet-<world>.webp`, `planet-<world>-sm.webp`, `core.webp`, `core-sm.webp` | transparent WebP (768 px and 384 px), placed by `components/cinematic/universe.ts` (`SPOTS`) on a painted backdrop (`bg-wide.webp` / `bg-tall.webp`) |
| The world each planet opens into | `world-<world>.webp` (16:9) and `world-<world>-tall.webp` (phones) | `components/cinematic/WorldScene.tsx`; the camera flies in through a circular portal (`fxState.portalR`) |
| Camera, scroll journey, fast travel | `UniverseStage.tsx`, `universe.ts`, `journey.ts` | CSS transforms driven by scroll; keys 1–6 / 0 and the HUD star map |
| Per-world weather, warp streaks, portal ring | `components/cinematic/fx/FxCanvas.tsx` + `fx/weather.ts` | one Canvas 2D layer (embers, data rain, film dust, sound waves, bokeh, wire voxels) |
| HUD, title sequence, sound cues | `fx/Hud.tsx`, `fx/TitleSequence.tsx`, `fx/sfx.ts` | DOM + CSS; WebAudio synth tones, sound off by default |

World order and colours (`components/cinematic/worlds.ts`, `fx/worldFx.ts`):

| Sector | World | Colour | Weather | Title motion |
|---|---|---|---|---|
| S-01 | GAME | `#ff9a2e` | embers | forge |
| S-02 | WEB | `#38a8ff` | data rain | glitch |
| S-03 | VIDEO | `#ff5a3c` | film dust + light leak | slate |
| S-04 | AUDIO | `#b45cff` | sound waves + equaliser | pulse |
| S-05 | CHARACTER | `#ff5fc1` | bokeh + sparkles | bloom |
| S-06 | 3D | `#3fb8ff` | wireframe voxels + floor grid | wire |

GAME, WEB and 3D are marked `plus: true` (SINA Plus worlds).

## Mobile

The Expo app reuses the same art, resized by `mobile/scripts/build-cosmos-assets.py`
into `mobile/assets/cosmos/` (backdrop, core, brand mark, six planets, six
tall world scenes). Planets orbit on `components/OrbitUniverse.tsx`; weather
is `components/SectionAtmosphere.tsx` (Animated views on the native driver).

## Performance

- FX quality tier (`pickQuality` in `fx/worldFx.ts`): reduced motion → off;
  Data Saver, ≤4 cores or ≤3 GB → low (≈45 % particles, DPR 1); otherwise
  high (DPR capped at 1.25).
- The canvas pauses while the tab is hidden; nothing autoplays sound.
- Phones get the `-tall` scenes and the 384 px planets.

## Licences

- Painted universe art: project brand art committed in `frontend/public/brand/universe`
  (and its phone copies in `mobile/assets/cosmos`). Its author and licence are
  not recorded in the repository; the owner should record them in
  `OWNERSHIP.md`. No third-party image packs are used.
- Effects, HUD and sound: written for this project (Canvas 2D, CSS, WebAudio
  synthesis); no samples, textures or third-party effect code.
- Fonts: Orbitron, Space Grotesk and Vazirmatn via `@fontsource`, all SIL OFL 1.1, self-hosted.

See `docs/CINEMATIC_LAYER.md` for how the app sections reuse this identity.

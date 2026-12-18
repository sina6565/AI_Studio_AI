# SINA AI STUDIO — Sound design (v3)

All interface sound in SINA AI STUDIO (web and mobile) is **original work of the
project**: it is synthesised from code, with no samples, recordings, sound
libraries or third-party audio. No paid service is used.

## The kit

Rendered by `tools/audio/render-ui-sounds.ts` (seed `sina-ui-kit-v3`, 44.1 kHz)
using the backend's own procedural sound generator
(`backend/src/game/media/sfx.ts`) plus small SINA-authored DSP helpers, then
encoded to MP3 with ffmpeg. Settings are recorded in `tools/audio/manifest.json`.

| Sound | Length | Used for | Web | Mobile |
|---|---|---|---|---|
| whoosh | 1.6 s | intro film exit, big transitions | ✓ | ✓ |
| hover | 0.07 s | pointer hover tick (mouse only) | ✓ | – |
| click | 0.12 s | button / tab / link select, mute toggle | ✓ | ✓ |
| zoom | 2.2 s | flying into a planet / entering a world | ✓ | ✓ |
| transition | 0.7 s | section change, warp | ✓ | ✓ |
| chart | 0.62 s | charts, gauges and stats drawing in (app-wide reveal) | ✓ | ✓ |
| hit | 0.3 s | GAME world live reel (fighting / arcade hits) | ✓ | – |
| engine | 2 s | GAME world rally scene | ✓ | – |
| servo | 0.9 s | SINA robot tricks | ✓ | ✓ |
| success | 0.9 s | a build is queued / finished | ✓ | ✓ |
| ambience-space | 16 s loop | web landing + space worlds | ✓ | – |
| ambience-city | 12 s loop | web WEB and 3D worlds | ✓ | – |
| ambience-robot | 10 s loop | web CHARACTER world | ✓ | – |
| music-home | 16.5 s loop | mobile Home, GAME and VIDEO worlds | – | ✓ |
| music-studio | 16.5 s loop | mobile Studio, AUDIO, CHARACTER and 3D worlds | – | ✓ |
| music-workspace | 16.5 s loop | mobile Dashboard, Jobs, Projects, Auth and WEB | – | ✓ |

Files: `frontend/public/sfx/*.mp3`, `mobile/assets/sfx/*.mp3`.
Regenerate: `node tools/audio/build.mjs` (needs ffmpeg).

## Engines

- **Web** — `frontend/src/components/cinematic/fx/sfx.ts`: one bus for every
  cue. Nothing plays before the visitor's first gesture (browser autoplay
  rules); the WebAudio context is created inside that gesture. Samples load
  lazily; the older WebAudio synth tones are the fallback. Cues are throttled
  per name so fast scrolling never machine-guns a sound.
- **Per-section ambience** — the landing asks for `space` in the hero and the
  space worlds, `city` in WEB / 3D, `robot` in CHARACTER (`ambienceForWorld`);
  silent under the intro film. Loops crossfade.
- **App-wide reveal** — `fx/reveal.ts`: panels, charts, gauges and stats rise
  in the first time they scroll into view; chart-like ones play `chart`.
- **Mobile** — `mobile/src/sound/sounds.ts` with `expo-audio` (loaded lazily;
  devices / tests without the native module stay silent). Three original low-volume
  music beds follow navigation focus; the previous loop is released on a section
  change, music pauses in the background and resumes on return. Shared
  `SoundTouchableOpacity` / `SoundPressable` controls add throttled click feedback
  across app buttons and gesture surfaces. The mobile build renders the assets
  before Metro bundles them.

## Preferences and accessibility

- On by default; **off by default with reduced motion** (web
  `prefers-reduced-motion`, mobile "Reduce motion").
- Mute toggle: web top bar (`SoundToggle`), mobile Home top bar. The choice is
  stored (`localStorage['sina-sound']`, AsyncStorage
  `@sina-ai-studio/sound`).
- Ambience and music loops never play with reduced motion.
- The intro film always starts muted; "Sound on" unmutes its own soundtrack.

## Licences

| Asset | Origin | Licence |
|---|---|---|
| UI sound kit + ambience loops | synthesised by project code (above) | project-owned, original work; may be released as CC0 by the owner |
| Intro logo film (`frontend/public/brand/intro/*`, `mobile/assets/intro/*`) | the owner's official 12 s SINA logo film, transcoded (720p 16:9 and 720×1280 vertical); master not committed | © M. Safarpour, all rights reserved |
| Intro film soundtrack | part of the owner's logo film | © M. Safarpour, all rights reserved |

No Freesound / stock / game audio is included anywhere.

## Art (§art)

- **Hero filmstrip + glossy black-chrome S** (`/brand/universe/filmstrip*.webp`,
  `chrome-s*.webp`): lifted from the owner's intro film end frame — © M. Safarpour.
- **Character turntable** (`/brand/universe/character-turntable*.webp`,
  `mobile/assets/cosmos/character-turntable.webp`): an 8-view turnaround sprite
  (150×320 per view) made for the project from its own CHARACTER-world art; no
  third-party characters. (Owner to confirm the provenance note.)
- **GAME world live reel** (fighting duel, rally stage, arcade shooter): drawn
  live by code on a 2D canvas — original scenes in the style of classic genres;
  no footage, characters or logos of existing games.
- **3D city** (traffic, sky train, drones, the "M. SAFARPOUR" billboard): drawn
  by code.

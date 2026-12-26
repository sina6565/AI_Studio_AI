# SINA AI STUDIO — Mobile (Android first)

Expo SDK 58 · React Native 0.88 · React 19.3 · TypeScript. The native `android/`
project is **generated** by `expo prebuild` (Continuous Native Generation) and is
not committed; `app.config.ts` is the single source of truth for app id, name,
icons and version.

## Quick start

```sh
cd mobile
npm ci
cp .env.example .env        # set EXPO_PUBLIC_API_URL
npm run type-check && npm run lint && npm test
npx expo start              # Expo Go / dev client
npm run android             # expo run:android (needs Android SDK + JDK 17)
```

## Home and worlds

- **Entry (2026-12-25)**: every launch opens with the cinematic logo reveal and the orchestral
  score (`src/components/EntrySplash.tsx`; see `docs/PRO_UPGRADE_2026-12.md`). Home also has a
  rail of seven section cards (each with its own art and orchestral cue) and the VIDEO world's
  moving "Iron Warden" film-strip hero.

- **Home** is the first screen whether or not you are signed in: the glowing
  SINA core with six orbiting planets (GAME, WEB, VIDEO, AUDIO, CHARACTER, 3D),
  the logo bar, the `EN | فارسی` switch (English by default, like the web app)
  and a one-idea prompt box. The orbit uses plain `Animated` on the native
  driver and pauses when Home is off screen, the app is in the background, or
  the system asks to reduce motion.
- Tapping a planet opens its **World**. GAME and WEB are working builders
  (`api.buildGame` → `game_build`, `api.buildWebsite` → `website_build`, one
  prompt each). Signed-out users are sent to sign in and land back on the same
  builder with their idea kept.
- **VIDEO, AUDIO, CHARACTER and 3D worlds** open a working creator
  (`src/components/WorldCreator.tsx`) wired to the backend that exists today,
  and each shows what this server can do right now:
  - **Audio**: music loops and sound effects from the free SINA procedural
    audio engine (`audio_generation` job), and voice through
    `POST /v1/tts/synthesize` (Piper for Persian when installed).
  - **3D**: one-prompt GLB (`POST /v1/assets3d`, free procedural builder, or the
    image→3D GPU worker when `gpuWorker` is healthy), progress, then a
    short-lived download link (`/download-url`).
  - **Character**: a full-body concept portrait (`image_generation`), a 1.8 m
    3D figure (`/v1/assets3d`) and a voice line (`/tts/synthesize`).
  - **Video**: storyboard keyframes now (`image_generation`); text→video
    (`video_generation`) only when a video provider is healthy in
    `/v1/health/detailed` (today only the optional Agnes adapter). Otherwise
    the screen says plainly that it **needs a GPU provider** and sends nothing.
  Results come only from the API (job polling every 2.5 s, `useJobWatcher`);
  nothing is faked. Known gap: in-app audio playback (needs `expo-audio`,
  not added yet), so finished sounds are listened to from Jobs in the web studio.
- **SINA, the studio guide** (`src/components/SinaAvatar.tsx`): an original
  animated orb character made from the studio's own painted gold core, with a
  glass visor, blinking light-blue eyes, a gold voice equaliser that moves
  while it talks and a small painted planet on a tilted gold orbit. Plain
  `Animated` on the native driver; it stands still under reduce motion and off
  screen. On Home it floats in the corner with a short greeting and quick
  picks (it folds into the orb after a few seconds); tapping it opens the
  **Guide** screen, which greets in English or Persian, gives a capability
  tour, asks "What shall we make today?" with chips for every feature, offers
  ready ideas, and routes a typed idea to the right world (`src/guide.ts`).
- Persian layout: the Home and World top bars mirror (logo / back on the
  right), and planet names are drawn in their own layer above the planets on a
  dark tag, so a passing planet never hides another planet's name.
- App icon, Android adaptive icon (foreground, background, monochrome) and the
  splash (on `#05070F`) are generated from the official logo — the black-chrome
  S with a gold glow (owner's choice, 2026-12-14) — `frontend/public/brand/logo/sina-mark-512.webp`.
- **Cinematic look (same art as the web landing).** Home and World sit on the
  landing's nebula (`CosmosBackdrop`); the orbit plane is tilted (seen from
  slightly above) with gold orbit paths; the core is the painted gold SINA
  planet with its film-strip S, and the six planets are the landing's illustrated
  worlds (castle island, glass city, movie camera, waveform, heroine, holo cube).
  Tapping a planet opens its World screen: the planet rushes toward you and opens
  into that world's scene, followed by the world's six-step route. Planets pass behind the core at the back of the orbit and in
  front of it at the front (a second, clipped copy; screen readers see one).
  Under the tagline "From a single idea to an entire universe" sits the glowing
  horizon, then the one-idea box and, when signed out, a Welcome / Login /
  Sign Up panel. No new dependencies: plain `Animated`, `Image` and `View`s.
- The artwork in `assets/cosmos/` is generated by
  `python3 scripts/build-cosmos-assets.py` (Pillow) from
  `frontend/public/brand/universe/*.webp` and `frontend/public/brand/logo/`.
  Re-run it when the landing's art changes.

## API base URL

The backend URL is read from `EXPO_PUBLIC_API_URL` (see `src/config.ts`), which
Expo inlines into the JS bundle at build time. Include the `/api` prefix.

| Target | Value |
| --- | --- |
| Android emulator → local backend | `http://10.0.2.2:3000/api` (default when unset) |
| Phone on same Wi‑Fi | `http://192.168.x.y:3000/api` (debug builds only; release blocks cleartext HTTP) |
| Staging (Render free) | `https://<service>.onrender.com/api` |

Rebuild the app (or restart Metro with `-c`) after changing it.

## APK from GitHub Actions (free, no EAS)

Workflow: `.github/workflows/mobile-android.yml`.

- Runs on every PR / push to `main` that touches `mobile/**`: lint, type-check,
  Jest tests, then `expo prebuild` + `./gradlew assembleRelease`.
- The APK is uploaded as the **`sina-ai-studio-android-apk`** artifact on the
  workflow run page (Actions → Mobile Android → run → Artifacts). Kept 14 days.
- It is a release build signed with the debug keystore: installable by side‑loading
  for testers, **not** for the Play Store. Store signing comes later via secrets.
- ABIs: `arm64-v8a` (phones) and `x86_64` (emulators).
- API URL for the build: the `api_url` input of a manual run (Run workflow), else
  the repository variable `MOBILE_API_URL`, else the emulator default. Set
  `MOBILE_API_URL` to the Render staging URL once it exists.

## Session limitation

The access token is kept in memory; a process restart requires signing in again.
Secure persistent storage (expo-secure-store) is a next step.

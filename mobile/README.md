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

- **Home** is the first screen whether or not you are signed in: the glowing
  SINA core with six orbiting planets (GAME, WEB, VIDEO, AUDIO, CHARACTER, 3D),
  the logo bar, the `EN | فارسی` switch (English by default, like the web app)
  and a one-idea prompt box. The orbit uses plain `Animated` on the native
  driver and pauses when Home is off screen, the app is in the background, or
  the system asks to reduce motion.
- Tapping a planet opens its **World**. GAME and WEB are working builders
  (`api.buildGame` → `game_build`, `api.buildWebsite` → `website_build`, one
  prompt each). Signed-out users are sent to sign in and land back on the same
  builder with their idea kept. The other four worlds say "coming soon".
- App icon, Android adaptive icon (foreground, background, monochrome) and the
  splash (on `#05070F`) are generated from the official mark
  `frontend/public/brand/sina-mark-512.webp`.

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

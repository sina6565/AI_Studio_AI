# Cinematic universe and world pages (web)

Owner request (2026-12-21): the web must be a motion-first experience at least as good as the mobile app.

## Routes

| Route | What it is |
| --- | --- |
| `/universe` | The universe: the SINA core in a tilted ring of seven worlds (lap 38 s, 56 s on phones and low-power devices, still under reduced motion), pointer parallax on three layers, a starfield that turns into warp streaks, kinetic headline, a typographic world list, the "one conductor" section and the founder section. |
| `/world/:key` | One world (`game`, `web`, `video`, `audio`, `character`, `threeD`, `image`). Only that world's capabilities, its own colours, backdrop, type and score, a live demo, three scroll-driven beats and the next world. |

Clicking a planet (or a world in the list) **dives** into it: the planet flies to the centre and swells past the camera while the stars streak, a coloured atmosphere fills the screen, and the world page finishes the entry by passing through the planet. **Back to universe** collapses the world into its planet and the universe pulls back out of it. Router state (`cosmosDive`, `cosmosReturn`) carries the transition and is cleared, so a reload never replays it. With `prefers-reduced-motion` every page opens at once.

The home page (`/`) is not changed here apart from a faster ring (`ORBIT_LAP_SECONDS` 90 → 52 s): the home hero is being rebuilt in the owner's open PRs #244 and #246. Once one of them lands, pointing the home planets at `/world/<key>` is a one-line follow-up.

## Live demos (all in the browser, nothing uploaded)

| World | Demo |
| --- | --- |
| Image | Before/after slider over five live colour grades on SINA keyframes. |
| Video | Storyboard → animatic: reorder shots, edit titles, pick 8/12/16 s, music on/off, preview, then **render a real video file** with canvas + MediaRecorder (VP9/Opus WebM, MP4 on Safari) and download it. CPU only. |
| Audio | SINA's Persian narration and scores through a Web Audio analyser (reactive ring + waveform). |
| Character | Eight-view turnaround turntable (drag, swipe, arrow keys) plus her voice. |
| 3D | Real-time turntable of a procedural lantern (three.js), drag to rotate, four finishes. |
| Game | A playable ten-second neon runner (seeded, unit-tested) plus real gameplay the game builder made. |
| Website | A page that assembles itself (nav, typed headline, hero wipe, sections, call to action) for three businesses. |

Cinematic video rendering appears only as a "Plus · early access" chip that opens the early-access form.

## Founder section

Drop the files into `frontend/public/brand/founder/` and rebuild:

- `founder.jpg`: portrait, about 1200 px tall, 4:5.
- `founder-talking.mp4`: talking portrait, H.264 + AAC, ideally ≤ 8 MB.

`vite.config.ts` detects them at build time (`__SINA_FOUNDER__`), so the page never requests a file that is not there. Without them the frame shows an abstract gold silhouette.

## Copy rules

User-facing copy never names models, providers or hardware and never explains internals. The architecture is described only as one orchestrator that coordinates specialist modules, each step running in a secure, isolated sandbox. `src/cosmos/cosmos.test.ts` enforces this for the cosmos copy and the studio provider notices.

## Performance

Scenes and demos are lazy chunks (the 3D demo loads three.js only on its own page). Loops write transforms directly (no React render per frame), pause when the tab is hidden or the canvas is off-screen, cap DPR at 1.5, and drop to a lighter tier on phones, Data Saver, ≤ 4 cores or ≤ 4 GB.

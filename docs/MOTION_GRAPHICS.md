# Motion graphics mode (prompt → MP4)

_Added 2026-12-22. Status: backend + CLI + CI render; **off by default**; no user UI yet._

## خلاصه

حالت «موشن‌گرافیک»: کاربر (یا خود ما برای تبلیغ سایت) یک جمله می‌نویسد → مسیر متنی رایگان SINA فقط **دادهٔ صحنه‌ها** را به شکل JSON می‌سازد (هرگز HTML یا کد نمی‌نویسد) → قالب‌های صحنهٔ خود SINA (فقط CSS، فارسی راست‌به‌چپ با فونت وزیرمتن) → رندر بی‌سر با **HyperFrames** (مجوز Apache-2.0) → MP4 با موسیقی نرم (رویه‌ای خود SINA یا ACE-Step). تا وقتی مالک `MOTION_GRAPHICS_ENABLED=true` نگذارد خاموش است و در دورهٔ کمپین هیچ بازدیدکننده‌ای نمی‌تواند اجرایش کند.

## How it works

```
prompt ─► planner (free text route, strict zod schema, ≤2 repairs, deterministic fallback)
       ─► MotionSpec JSON (aspect, locale, theme, music, 1–8 scenes, 4–30 s)
       ─► composer: SINA scene templates → one HyperFrames composition (index.html, CSS @keyframes only)
       ─► hyperframes render (headless Chromium, 1 worker)  → silent MP4
       ─► soundtrack: procedural (SINA) | acestep (own HF Space) | none  → ffmpeg mix (low-pass, fades, AAC)
       ─► MP4 on disk (MOTION_STORAGE_DIR/<jobId>/video.mp4 + spec.json)
```

- Scene kinds: `title`, `kinetic`, `stat`, `list`, `quote`, `logo`, `cta`. Themes: `sina_gold`, `neon_blue`, `sunset`, `aurora`, `mono`. Aspects: 16:9 (1280×720), 9:16 (720×1280), 1:1 (1080×1080).
- Safety: the model fills data only; every string is HTML-escaped; the spec schema is `.strict()` (no extra keys); the page loads nothing from the network; the stat scene is told never to invent numbers.
- Persian: `lang="fa" dir="rtl"`, Vazirmatn (OFL, already in the repo under `tools/godot-engine-runner/assets/fonts/`).
- Code: `backend/src/motion/` (`schema.ts`, `planner.ts`, `composer.ts`, `renderer.ts`, `soundtrack.ts`, `jobRunner.ts`, `cli.ts`), route `backend/src/api/routes/motion.ts`, Orchestrator branch for `animation_generation` with `input.mode = "motion_graphics"` (5 credits, existing price for that job type).

## Licences

| Piece | Licence | How it is used |
|---|---|---|
| HyperFrames CLI `hyperframes@0.10.62` (https://github.com/heygen-com/hyperframes) | Apache-2.0 | Separate executable, pinned; not bundled in the backend `package.json`. Telemetry off (`DO_NOT_TRACK=1`). |
| GSAP | Webflow "No Charge" licence (bars tools competing with Webflow's visual animation builder) | **Not used.** HyperFrames' own examples use it; SINA's templates use CSS keyframes only. |
| Remotion | company licence | **Not used.** |
| Vazirmatn | SIL OFL 1.1 | Copied next to each composition. |
| Procedural music | Original SINA code | Default soundtrack. |
| ACE-Step 1.5 | MIT | Only when `music: "acestep"` and the `hf_space_music` provider is configured; else falls back to procedural. |
| Chromium / ffmpeg | BSD-style / LGPL-GPL (system packages) | Separate processes. |

## API (all behind `MOTION_GRAPHICS_ENABLED=true`)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/motion/capabilities` | auth; `enabled`, `ready` (tools found), options |
| POST | `/api/v1/motion/plan` | auth; `{prompt, aspect?, locale?, theme?, durationSec?, music?}` → spec only (no render) |
| POST | `/api/v1/motion` | auth; same body or `{spec}` → `202 {jobId}` (job type `animation_generation`) |
| GET | `/api/v1/motion/:jobId/video.mp4` | auth, owner only, supports `Range` |
| GET | `/api/v1/motion/:jobId/download-url` | auth → 1 h tokenized URL `/api/v1/motion/file/:jobId/:token/video.mp4` |

While disabled every write answers `503 MOTION_DISABLED`; with the flag on but tools missing, the job fails with `MOTION_RENDERER_UNAVAILABLE` (credits refunded by the existing job billing).

## The site's own promo loops

Specs live in `docs/promo/motion/` (`launch-en.json`, `launch-fa.json`, `launch-en-vertical.json`). The workflow **Motion graphics (HyperFrames render)** (`.github/workflows/motion-graphics.yml`) renders them on every PR that touches the motion code and on manual run (choose `looks` or `delivery` quality), with the official mark `frontend/public/brand/logo/sina-mark-512.webp`, and uploads the artifact `motion-promo-loops` (MP4 + contact sheets, 14 days).

Local run:

```bash
npm i -g hyperframes@0.10.62          # once; DO_NOT_TRACK=1 keeps telemetry off
cd backend && npm run build
node dist/motion/cli.js --spec ../docs/promo/motion/launch-fa.json --out /tmp/launch-fa.mp4 \
  --brand-mark ../frontend/public/brand/logo/sina-mark-512.webp --quality looks
node dist/motion/cli.js --prompt "Launch teaser for my bakery" --out /tmp/teaser.mp4 --aspect 9:16
```

## Hosting on free infra

- **GitHub Actions (now):** promo loops; ~16 s 720p clip ≈ 50 s render on a 2-vCPU ARM sandbox with software GL (x64 runners similar or faster).
- **Render free (later):** build the image with `--build-arg INSTALL_MOTION=true` (+ Debian `chromium`, `ffmpeg`, ~300 MB image growth). One render at a time (`MOTION_RENDER_WORKERS=1`, HyperFrames' render lock queues the rest); Chromium needs ~250 MB, so on 512 MB keep Godot builds and motion renders from overlapping (ENGINE_MAX_CONCURRENCY=1 already). Not measured on Render yet.
- **Campaign mode:** the frontend guard blocks every action, and the backend flag is off — users cannot run it until the owner opens it.

## Owner to-do (to open it to users)

1. Decide when motion graphics should open (after the campaign).
2. Build/deploy the backend image with `INSTALL_MOTION=true`; set Render env `MOTION_GRAPHICS_ENABLED=true`.
3. Optional: `MUSIC_PROVIDER=acestep` + the `sina-music` Space for AI music instead of procedural.
4. A Studio UI (VIDEO world → "Motion graphics") is not built yet.

## Test status (2026-12-22)

- Unit tests: `backend/src/motion/motion.test.ts` (26) — schema, planner (LLM, repair, fallback, injection), composer (escaping, RTL, timeline), renderer args, soundtrack, job gating, storage paths, tokens.
- Real render (sandbox, ARM64, Chromium headless shell + SwiftShader): EN 14.5 s and FA 16.4 s 1280×720 MP4 with AAC music — PASS (frames checked by contact sheet).
- CI render on GitHub Actions: see the PR checks.
- Live user path through Render: NOT AVAILABLE (flag off, image without the renderer).

# Backend on SnapDeploy (free tier)

Live address: **https://ai-studio-ai-4b548.containers.snapdeploy.app**
(`/` answers `{"status":"ok","service":"ai-platform-backend",…}` when the image has no built frontend; `/health` is the liveness probe).

See also `docs/DEPLOYMENT.md` (release checklist) and `docs/OPERATIONS.md`.

## What SnapDeploy runs: two containers

SnapDeploy's free **Small** containers accept a Dockerfile of at most **3,000
bytes** and **2 build stages**. So:

- the **repository-root `Dockerfile` is the SnapDeploy api image** (the existing
  container `ai-studio-ai-4b548` always builds the root `Dockerfile` from `main`;
  its Dockerfile Path cannot be changed after creation);
- `deploy/snapdeploy/engine.Dockerfile` is the SnapDeploy engine image;
- the **full image** (Godot + Piper + backend + frontend, 4 stages, too big for
  Small) moved to `deploy/full/Dockerfile` and stays the image for Render
  (`render.yaml`) and the CI "Docker image" job.

CI job **"SnapDeploy split images"** fails if the root `Dockerfile` or
`deploy/snapdeploy/engine.Dockerfile` goes over 3,000 bytes or 2 stages
(`.github/scripts/check-snapdeploy-dockerfiles.mjs`), builds both images and
smoke-tests them at `--memory=512m`.

**Every push to `main` triggers a SnapDeploy build of the api container** (5
deploys per 12 h on free, failed builds count), so batch merges to `main` when
deploys are scarce.

| Setting | Container 1 — **api** (main) | Container 2 — **engine** (optional) |
|---|---|---|
| What it runs | backend API + built web frontend (`/`, `/health`, `/api/v1`) | Persian TTS: Piper 1.9.0 + default voice `fa_IR-amir-medium`, behind a tiny Node server (`deploy/snapdeploy/engine-server.js`) |
| Repository / branch | `sina6565/AI_Studio_AI`, `main` — **not** any lookalike repo | `sina6565/AI_Studio_AI`, branch **`0-snapdeploy-engine`** (see below) |
| Dockerfile Path | `Dockerfile` (repository root, the default) | `deploy/snapdeploy/engine.Dockerfile` |
| Build Context | repository root (`.`, leave empty) | repository root (`.`, leave empty) |
| Port | `3000` | `3000` |
| Health check path | `/health` (never `/health/ready`) | `/health` |
| Size / stages | 2 stages, see CI summary for bytes | 1 stage |
| Architecture | ARM64 on SnapDeploy (CI builds amd64; ARM64 is not tested in CI) | ARM64 (`piper-tts` and `onnxruntime` ship aarch64 wheels) |

**Not in the api image:** Godot and Piper.
- One-prompt games use the existing **scene-viewer fallback** (`GODOT_ENGINE_ENABLED=false` is set in the image; `/health/detailed` shows `engines.godot4.webExportReady: false`). Godot game export is **not** offloaded to the engine container: the Godot builder is stateful (per-project workspace, preview files served by the API, model-driven agent loop, edits of earlier versions), so remoting it is a separate project. Use `deploy/full/Dockerfile` (Render, or a larger host) when Godot web builds are needed.
- Persian TTS goes to the engine container when `PIPER_REMOTE_URL` is set; otherwise Persian TTS is simply off (`engines.piper.mode: "off"`, `GET /api/v1/tts/voices` → `piperAvailable: false`, `POST /api/v1/tts/synthesize` in Persian → 503 `TTS_UNAVAILABLE` unless another speech provider is enabled). The backend never crashes because either is missing.

### Why the engine container uses branch `0-snapdeploy-engine`

SnapDeploy's "+ Deploy" form lists only the first 30 branches alphabetically,
so `main` cannot be picked for a new container in a repo with many branches.
Workflow `.github/workflows/snapdeploy-engine-branch.yml` force-updates the
dedicated deploy branch **`0-snapdeploy-engine`** to `main`'s commit on every
push to `main` (and on manual *Run workflow*). The name sorts first, so it is
always in the dropdown. Never commit to that branch by hand: it is overwritten.
`main` itself is never force-pushed.
Because the branch moves with every push to `main`, an engine container with
auto-deploy on also rebuilds on every merge (it spends deploys too); turn its
auto-deploy off in SnapDeploy if deploys are scarce and redeploy it by hand.

### How the two containers are linked

| api variable | engine variable | Notes |
|---|---|---|
| `PIPER_REMOTE_URL` | — | engine's public address, e.g. `https://<engine-name>.containers.snapdeploy.app` (must be `https`; `http` only for `localhost`) |
| `PIPER_REMOTE_SECRET` | `ENGINE_SHARED_SECRET` | **the same** random value, at least 24 characters (e.g. `openssl rand -hex 32`). The api sends it as `x-engine-secret`; the engine refuses to start without it and answers 401 to a wrong one |
| `PIPER_REMOTE_TIMEOUT_MS` (optional) | `ENGINE_TTS_TIMEOUT_MS`, `ENGINE_TTS_MAX_CHARS` (optional) | defaults 90000 ms / 90000 ms / 1000 characters |

Leave `PIPER_REMOTE_URL` unset and nothing changes (local `piper` if installed, otherwise off). In remote mode the api still checks voice licensing and Persian-only input before calling the engine; the engine accepts only voice files baked into its image, 16 KB request bodies, one synthesis at a time (429 when busy), and returns at most 16 MB of audio.

**Sleep caveat (free tier):** SnapDeploy only wakes a sleeping container for a *browser* visit; server-to-server calls get its HTML "waking up" page. The api treats that page as `503 TTS_ENGINE_UNAVAILABLE` (retryable) rather than failing hard. Each container also spends its own share of the 100 container-hours a month. If Persian TTS on demand matters more than hours, open the engine's address in a browser to wake it before use; do **not** add a keep-alive pinger (see below).

## Environment variables for the api container (names only — values never go in git)

The engine container needs only `ENGINE_SHARED_SECRET` (and optionally `ENGINE_TTS_TIMEOUT_MS`, `ENGINE_TTS_MAX_CHARS`, `PIPER_DEFAULT_VOICE`).

**Required**

| Name | Notes |
|---|---|
| `NODE_ENV` | `production` (the image sets it; do not override it with `development`) |
| `JWT_SECRET` | ≥ 32 random characters; production start-up refuses weak or placeholder values |
| `MONGODB_URI` | MongoDB Atlas free M0 string (`…mongodb.net/sina?retryWrites=true&w=majority`). Atlas **Network Access** must allow `0.0.0.0/0` (SnapDeploy has no fixed IP) |
| `CORS_ORIGIN` | comma-separated, **no `*`** (production start-up refuses a wildcard): `https://sina-ai-studio-preview.sinasaket35.workers.dev,https://sina-ai-studio.pages.dev` (+ your own domain later) |
| `QUEUE_MODE` | `inline` (no Redis on the free container; `auto` also works but tries Redis first) |

**AI providers (free routes; each is off until its key is set)**

| Name | Notes |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Workers AI — primary image (FLUX) and text route |
| `CLOUDFLARE_AI_ENABLED`, `CLOUDFLARE_AI_TEXT_ENABLED` | `true` |
| `TEXT_PROVIDER_FALLBACK_ORDER`, `IMAGE_PROVIDER_FALLBACK_ORDER` | e.g. `cloudflare-workers-ai,pollinations` (see `render.yaml`) |
| `GOOGLE_API_KEY` (or `GEMINI_API_KEY`) | Gemini free tier |
| `GROQ_API_KEY`, `GROQ_ENABLED` | Groq free plan (agent/tool route) |
| `OPENROUTER_API_KEY` | `:free` models only |
| `HF_TOKEN` | Hugging Face (optional) |
| `POLLINATIONS_ENABLED` | keyless last resort (default on; `false` turns it off) |

**Optional**

| Name | Notes |
|---|---|
| `CONTACT_IP_SALT` | HMAC salt for contact/waitlist IP hashes (falls back to `JWT_SECRET`) |
| `GOOGLE_OAUTH_CLIENT_ID` | Google sign-in (off when empty) |
| `REDIS_URL` | only if you add an external free Redis; otherwise leave unset with `QUEUE_MODE=inline` |
| `STORAGE_TYPE`, `STORAGE_PATH`, `WEBSITE_ARTIFACT_DIR` | `local`, `/tmp/ai-platform-storage`, `/tmp/sina-website-artifacts` — the free container has **no persistent disk**; files vanish on sleep/wake/redeploy |
| `MUSIC_PROVIDER`, `HF_MUSIC_SPACE`, `HF_MUSIC_TOKEN` / `HF_SPACE_TOKEN` / `HF_TOKEN` | AI music via ACE-Step (own Space, then the official public Space); on by itself when a token is set (`docs/CREATION_QUALITY.md`) |
| `PIPER_REMOTE_URL`, `PIPER_REMOTE_SECRET` | link to the engine container (table above) |
| `MCP_ENABLED`, `MOTION_GRAPHICS_ENABLED`, `CREDITS_ENFORCEMENT_ENABLED` | feature switches, all off by default |
| `PLUS_BETA_OPEN_ACCESS` | **leave unset.** Since 2026-12-25 the website/game/3D-character builders are Plus-only in production whatever `PLUS_GATING_ENABLED` says; `true` reopens them for everyone |
| `HEALTH_DETAILED_TOKEN` | 16+ random characters; send as `x-health-token` to see the full `/health/detailed` (DB host, providers). Without it the report is redacted |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` | Telegram channel discount for Plus (`docs/TELEGRAM_DISCOUNT.md`), off when empty |

## Free-tier limits (checked 2026-12-23 on snapdeploy.dev/docs/free-tier and /terms)

- 4 containers per account, Small only (512 MB / 0.25 vCPU), no credit card.
- **100 container-hours a month** per account (sleeping time does not count). At 100 % the container cannot start until the monthly window resets.
- Sleeps after ~15 minutes without traffic; a **browser** visit wakes it in ~60–90 s. **Scripts, cron jobs, monitors and server-to-server calls (including our Cloudflare Worker) get the 503 wake page and do not wake it.**
- 5 deploys in any 12 hours (max 10/day); failed builds count. Builds up to 60 min.
- 100 requests/min per IP per app (then 429 for 10 min).
- No persistent disk; databases are paid add-ons → keep using **MongoDB Atlas free M0** (port 27017 is reachable).
- No custom domain / WebSockets on free.
- Paid options exist (Always-On from $12/month per container, $1 "Sprint Pack" for 24 h). **Not used — free resources only.**

### Keep-alive: not allowed

SnapDeploy's terms (free-tier fair use) allow pausing or restricting free containers that "manufacture activity to defeat auto-sleep", and its docs say pings to `/health` don't keep a container awake anyway. **Do not add an uptime pinger or cron keep-alive.** Expect a 60–90 s cold start for the first visitor after a quiet period.

## How the public site talks to it

- **Preview Worker** (`deploy/cloudflare/preview-worker`, `sina-ai-studio-preview.sinasaket35.workers.dev`): the site keeps calling same-origin `/api/...`; the Worker forwards only `GET /api/v1/health`, `POST /api/v1/contact`, and — when `WAITLIST_VIA_BACKEND = "true"` in its `wrangler.toml` — `POST /api/v1/waitlist` to `BACKEND_URL`. No CORS needed. An HTML wake page comes back as JSON `503 BACKEND_ASLEEP`; for the waitlist any 404/5xx keeps the friendly `503 NOT_OPEN_YET`. Campaign mode stays on: every other `/api` path is 404 and the app itself sends nothing else.
- **Cloudflare Pages workflow**: optional repository variable **`API_URL`** (e.g. `https://ai-studio-ai-4b548.containers.snapdeploy.app/api`) becomes `VITE_API_URL` at build time. Leave it empty while the waitlist should go to the Pages Function (it then uses same-origin `/api`); when set, *all* calls — waitlist included — go straight to the backend, which then needs `CORS_ORIGIN` to list the Pages origin.

### Before switching the waitlist to the backend

1. The deployed backend must be a build of current `main` (`POST /api/v1/waitlist` exists since #233) with `MONGODB_URI` connected (`/health/ready` → 200).
2. Behind the Worker every visitor reaches the backend from Cloudflare's addresses, so the backend's per-IP limits (waitlist 5 per 15 min) would be shared by everyone — keep the waitlist on the Pages Function (always on, same Atlas) unless that is solved.
3. The Pages Function stores in `sina.waitlist`; the backend stores in its own `waitlistentries` collection — pick one store, don't split the list.

## Production lockdown (2026-12-25)

Audit of the live api container (`ai-studio-ai-4b548`, read-only requests, 2026-12-25 23:20 Tehran)
and what changed in the code:

| Was open | Fix (server side) |
|---|---|
| `PLUS_GATING_ENABLED` unset → `gatingEnabled:false`: **any signed-up user could run the website builder, game builder and 3D character for free** (the Plus page even said "Beta testers: every builder is open to you for now, free") | In `NODE_ENV=production` the Plus gate is always on (`402 PLUS_REQUIRED`); `PLUS_GATING_ENABLED=false` is ignored there. Only `PLUS_BETA_OPEN_ACCESS=true` reopens it. Admins still pass. |
| Mobile CHARACTER "3D figure" ran through the free 3D-asset route and was locked only in the app UI | The app sends `purpose: "character"`; the server treats that 3D job as the Plus-only 3D character (`/assets3d`, `/assets3d/instant`, `/jobs`), quota `characters_3d` |
| `GET /health/detailed` (public) returned the MongoDB Atlas shard host, database name, collection count and every AI provider with a key | Redacted in production (status, DB connected/state, queue mode, engines); full report only with `x-health-token: $HEALTH_DETAILED_TOKEN` |
| Phone OTP **test mode** returns the code to the caller (`devCode`): if `PHONE_AUTH_ENABLED=true` were set without an SMS gateway, anyone could sign in as any number (live: phone sign-in was off, so not exploitable today) | Phone sign-in is refused in production unless a live gateway (OTPy) is configured |
| CORS: already limited to `CORS_ORIGIN` (Pages + preview Worker); a foreign origin got a **500** | Now `403 CORS_ORIGIN_DENIED` with no CORS headers; wildcard `*` is still refused at start-up |

Checked and already closed: dev-mock ads and the mock payment gateway are impossible in production;
`/studio-mcp`, `/mcp`, `/models`, `/jobs`, `/credits/ads/*` need a token; admin routes check the
database role; `/video/*` is disabled (`VIDEO_ROUTER_ENABLED` off). Still public by design: plans and
pricing, credit costs/policy, TTS voice list, website options, game genres, the CC0 game library,
guide questions (rate-limited), contact and waitlist, signed preview/download links.

# Backend on SnapDeploy (free tier)

Live address: **https://ai-studio-ai-4b548.containers.snapdeploy.app**
(`/` answers `{"status":"ok","service":"ai-platform-backend",…}` when the image has no built frontend; `/health` is the liveness probe).

See also `docs/DEPLOYMENT.md` (release checklist) and `docs/OPERATIONS.md`.

## What SnapDeploy runs

| Item | Value |
|---|---|
| Repository / branch | `sina6565/AI_Studio_AI`, branch `main` (push-to-deploy) — **not** any lookalike repo |
| Dockerfile | repository-root `Dockerfile` (backend + built frontend + Godot 4.7.2 headless + Piper TTS) |
| Architecture | SnapDeploy builds images for **ARM64**; `tools/godot-engine-runner/scripts/fetch-godot.sh` picks the arm64 Godot build |
| Container port | `3000` (`EXPOSE 3000`, `PORT` defaults to 3000) |
| Liveness / health check path | `/health` (also `/health/live`, `/api/v1/health`) — never `/health/ready` |
| Readiness | `/health/ready` — `503` until MongoDB is connected. SnapDeploy shows its own HTML "Waking up your container…" page for that 503, so read it as "database not connected", not "asleep" |
| Size | Small: 512 MB RAM, 0.25 vCPU (the image's low-memory Godot "pack" export fits; the full editor exporter does not) |

## Environment variables to set in SnapDeploy (names only — values never go in git)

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
| `MUSIC_PROVIDER`, `HF_MUSIC_SPACE`, `HF_SPACE_TOKEN` | AI music via the `sina-music` ZeroGPU Space (`docs/HF_SPACES.md`) |
| `MCP_ENABLED`, `MOTION_GRAPHICS_ENABLED`, `PLUS_GATING_ENABLED`, `CREDITS_ENFORCEMENT_ENABLED` | feature switches, all off by default |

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

# SINA Video Router

Owner decision (2026-12-25): **SINA does not run video models.** It sends the user's prompt to free,
hosted video engines over their public API and returns the video. No paid API is used.

- Registry: `backend/src/video/engines.json` (validated by `backend/src/video/registry.ts`)
- Server fallback: `backend/src/video/router.ts`, `POST /api/v1/video/route`
- Browser path: `frontend/src/video/videoRouter.ts` (`@gradio/client`), used by the Video studio (`/studio/video`)
- Ad gate: `backend/src/video/tickets.ts` + the existing `monetization/ads/adGate.ts`
- Feature flag: `VIDEO_ROUTER_ENABLED` (default **false**). While it is off, `GET /api/v1/video/engines`
  answers `{enabled:false}`, every other video-router route is `404 VIDEO_ROUTER_DISABLED`, and the
  Video studio keeps its existing job flow (`POST /jobs video_generation`). No UI changes while off.

## How a video is made

```
Video studio ──(1) rewarded ad (existing useAdGate, placement gate:video_generation)
             ──(2) POST /api/v1/video/ticket {adGateToken}      server consumes the ad view (one-time) → ticket
             ──(3) browser → engine 1 (Hugging Face Space, @gradio/client, visitor's own anonymous quota)
                     quota / queue full / asleep / timeout / no file → engine 2 → engine 3 …
             ──(4) all browser engines failed → POST /api/v1/video/route {ticket, prompt…}
                     server walks the same engines (Space health check first; collaborator token if set)
             ──(5) video shown with the engine name and licence; POST /api/v1/video/complete spends the ticket
```

- **Browser first** (step 3): each visitor uses their own anonymous Hugging Face ZeroGPU quota, so SINA's
  server pays nothing and one busy visitor does not use up everyone's quota. No token is ever sent to the browser.
- **Server fallback** (step 4): uses `HF_VIDEO_TOKEN` when the Space owner has set it (that account's ZeroGPU
  quota). Without a token the server is an anonymous datacenter caller, which ZeroGPU usually refuses
  ("exceeded your ZeroGPU runs limit"), so the fallback is mainly useful once the token is set.
- **Fallback rules**: next engine on `quota`, `queue_full`, `unavailable` (asleep, paused, building, 404/503),
  `timeout`, `bad_output` (no video file) or any other engine error. A **safety refusal stops** the walk
  (another engine is not a way around a refusal). A Space whose Hub runtime stage is `PAUSED`, `RUNTIME_ERROR`,
  `BUILD_ERROR`, `CONFIG_ERROR`, `NO_APP_FILE` or not found is skipped without being called (stage cached 2 min).
- **Status shown to the user**: the engine being tried, why the previous one was skipped (quota used up, queue
  full, asleep…), the server step, and on success "Made with <engine> · licence <id>".
- **Switching engines needs no UI change**: the studio reads the list from `GET /api/v1/video/engines`. Add,
  remove, reorder or disable engines in `engines.json`, or per deployment with `VIDEO_ROUTER_ENGINES` /
  `VIDEO_ROUTER_DISABLED_ENGINES`. The studio also offers an engine choice ("Auto" by default) with the existing
  chip component; a picked engine goes first and the others stay as fallbacks.

## Monetization (unchanged rule)

Every video still needs a fresh, server-verified rewarded ad (`VIDEO_AD_GATE_ENABLED`, defaults to
`PLUS_GATING_ENABLED`; Plus/admin exemptions exactly as `jobBilling.needsAdGate`).

- `POST /video/ticket` and `POST /video/route` (without a ticket) consume the same one-time ad-gate token as
  `POST /jobs video_generation` (`403 AD_REQUIRED`, `403 AD_GATE_INVALID`, `409 AD_GATE_USED`, `410 AD_GATE_EXPIRED`).
- A ticket is HMAC-signed, bound to the user, valid `VIDEO_TICKET_TTL_SECONDS` (default 15 min) and unlocks
  **one** video: it is spent by `/video/complete` (browser path) or by a successful `/video/route`.
  Errors: `403 VIDEO_TICKET_INVALID`, `409 VIDEO_TICKET_USED`, `410 VIDEO_TICKET_EXPIRED`.
- No video, no loss: if `/video/route` fails on every engine, a directly consumed ad view is released and an
  unspent ticket stays valid, so the user retries without watching another ad.
- Limits: spent tickets are remembered in memory on one API instance. With several instances a replay inside the
  TTL is possible; move the spent list to the credit store before scaling out. The browser path cannot be
  enforced by SINA (anyone can call a public Space directly); the ad gate protects SINA's own flow and the server route.

## API

| Route | Auth | Body | Answer |
| --- | --- | --- | --- |
| `GET /api/v1/video/engines` | public | — | `{enabled, engines[]}` (id, name, licence + `commercialUse`, Space id if browser-callable, api, arg template, limits, queue note, enabled, `disabledReason`) |
| `GET /api/v1/video/health` | public | — | each enabled engine's Hugging Face runtime stage |
| `POST /api/v1/video/ticket` | user | `{adGateToken?, engineId?}` | `201 {ticket, expiresAt, adGateConsumed, engines[]}` |
| `POST /api/v1/video/complete` | user | `{ticket, engineId?}` | `{spent:true}` |
| `POST /api/v1/video/route` | user | `{prompt, seconds?, aspect?: 16:9 \| 9:16 \| 1:1, negativePrompt?, seed?, engineId?, ticket? \| adGateToken?}` | `{engine, attempts[], contentType, sizeBytes, video: data URL}`; `429 VIDEO_QUOTA`, `503 VIDEO_ALL_ENGINES_FAILED`, `400 VIDEO_REFUSED`, `503 VIDEO_NO_ENGINE` (with `details.attempts`) |

`/route` is rate limited (`VIDEO_ROUTER_RATE_LIMIT_PER_MINUTE`, default 6) and time limited per engine
(`VIDEO_ROUTER_SERVER_TIMEOUT_MS`, default 240 s). A host that cuts long HTTP requests (for example a proxy at
100 s) will end slow server fallbacks early; the browser path is not affected.

## Engines (verified 2026-12-25)

Verification method: Hugging Face Hub API (`/api/spaces/<id>`: runtime stage, hardware, models), the Space's
`/gradio_api/info` (exact endpoint and parameters), the model card licence, then a real text-to-video call from
the build sandbox (`gradio_client`, anonymous).

**Live result (2026-12-25, from the build sandbox, anonymous):**

- `ltx-video-distilled`: **video produced end to end through the server route** (`routeVideo`, the same code as
  `POST /video/route`): H.264 MP4, 704x480, 1.9 s, 57 frames, 223 KB, about 8 s including the queue.
- `wan-2.2-ti2v-5b`, `cogvideox-2b`, `ltx-2.5`: the Space is RUNNING and the call with our argument list was
  accepted up to the GPU step, then refused with Hugging Face's anonymous limit ("You have exceeded your ZeroGPU
  runs limit. Authenticate with a Hugging Face token…"). API path and arguments verified, **no video file yet**.
  A real visitor browser (own anonymous quota) or `HF_VIDEO_TOKEN` is needed to see their output.
- The first `ltx-2.5` call also showed its minimum short side is 512 px; the registry was corrected (896x512) and a
  re-check with the corrected size passed argument validation and reached the quota step.
- Note: Gradio's plain REST call API (used by the server) hides some error texts (`error: null`). The server then
  records `error` instead of `quota`; it still falls back to the next engine, but the final code can be
  `VIDEO_ALL_ENGINES_FAILED` where `VIDEO_QUOTA` would be more precise. The browser path (`@gradio/client`) sees the full message.

| Order | Engine id | Space (exact id) | Endpoint | Model / licence | Commercial use | Stage 2026-12-25 | Enabled |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 (when set) | `sina-own-space` | `HF_VIDEO_SPACE` (collaborator's account) | `HF_VIDEO_API` (default `/generate`) | whatever the owner hosts | must be yes | — | only when `HF_VIDEO_SPACE` is set |
| 1 | `ltx-video-distilled` | `Lightricks/ltx-video-distilled` | `/text_to_video` | LTX-Video 0.9.8 13B distilled, LTXV Open Weights License 0.X | conditional: royalty-free for entities under USD 10M annual revenue | RUNNING, zero-a10g; **video verified live** | yes |
| 2 | `wan-2.2-ti2v-5b` | `AlekseyCalvin/FastWan2.2_5B_TI2V` | `/generate_video` (image optional → text-to-video) | FastWan2.2-TI2V-5B (base Wan-AI/Wan2.2-TI2V-5B), Apache-2.0; Space code licence not declared | yes | RUNNING, zero-a10g | yes |
| 3 | `cogvideox-2b` | `zai-org/CogVideoX-2B-Space` | `/generate` | zai-org/CogVideoX-2b, Apache-2.0 | yes | RUNNING, zero-a10g (reserves 240 s GPU per run) | yes |
| 4 | `ltx-2.5` | `Lightricks/LTX-2.5` | `/run` | LTX-2.5, LTX-2.x Community License | conditional: under USD 10M annual revenue | RUNNING, zero-a10g | yes |
| — | `cogvideox-5b` | `zai-org/CogVideoX-5B-Space` | `/generate` | CogVideoX-5b, CogVideoX License | **registration required** for commercial use | PAUSED | **no** (licence rule) |
| — | `wan-2.1-official` | `Wan-AI/Wan2.1` | not documented | Wan2.1-T2V-14B, Apache-2.0 | yes | RUNTIME_ERROR | **no** (Space broken) |

Checked and left out:

- Wan 2.2 / 2.1 Spaces with the most likes (`zerogpu-aoti/wan2-2-fp8da-aoti-faster`, `r3gm/wan2-2-fp8da-aoti-preview`,
  `multimodalart/wan2-1-fast`, `prithivMLmods/Wan2.2-Fast`) are **image-to-video only** (input image required).
- `Lightricks/LTX-2-3` requires an input image; `alexnasa/ltx-2-TURBO` is a community copy (LTX-2, same conditional licence) kept as a candidate.
- `Lightricks/ltx-2-distilled` (RUNTIME_ERROR), `rahul7star/Wan2.2-T2V-A14B` and `Heartsync/Wan-2.1-T2V-1.3B-LoRA` (PAUSED),
  `wana14/Wan-2.2-5B` (BUILD_ERROR), `Wan-AI/Wan-2.2-5B` (not public).

Licence rule (enforced in code, tested): an engine whose `commercialUse` is `no` or `registration` is always
disabled, whatever `engines.json` or the environment says. `conditional` (revenue threshold) is allowed and is
shown to the user with the licence id; re-check when SINA's annual revenue approaches USD 10M.

Community Spaces (FastWan) can change their API or disappear without notice; the health check and fallback
cover that, and `engines.json` is the one place to fix it.

## Our own Space (collaborator account)

The owner's sister (a repo collaborator) can host a SINA video Space on her own Hugging Face account and add her
token herself. Nobody else handles the token value.

1. Create a Gradio Space on ZeroGPU with a model whose licence allows commercial use (Wan 2.2 TI2V-5B or
   CogVideoX-2B, both Apache-2.0, are good choices). Expose one endpoint, by default `/generate`, taking
   `(prompt, negative_prompt, duration_seconds, width, height, seed)` and returning a video file.
2. Host (SnapDeploy / Render) environment: `HF_VIDEO_SPACE=<her-account>/<space>`; optional `HF_VIDEO_API` if the
   endpoint has another name; `HF_VIDEO_SPACE_PRIVATE=true` if the Space is private (then only the server calls it).
3. She adds `HF_VIDEO_TOKEN` herself as a host secret (and, if a workflow ever needs it, as a GitHub Actions
   secret). It is read only on the server, sent only as a bearer header to Hugging Face, never logged and never
   returned by any API (tests check this).
4. With `HF_VIDEO_SPACE` set, `sina-own-space` becomes the first engine; the public engines stay as fallbacks.

## Prompt rewrite and shared token (2026-12-25)

- `POST /api/v1/video/prompt` (auth, flag on): any-language idea → one English shot prompt through the free
  text pool, rule-based fallback. The Video Studio calls it before each render (keeps its own text on failure).
- Engine calls use `HF_VIDEO_TOKEN`, else the host's shared `HF_TOKEN`.
- `hf-spaces/sina-video` is SINA's own Space for this contract (Wan 2.2 TI2V-5B, Apache-2.0). Hugging Face only
  lets a free account host ZeroGPU Spaces once it is 30 days old; see `docs/CREATION_QUALITY.md`.

## TAAFT (There's An AI For That) — checked 2026-12-25, not added

The owner asked to use TAAFT's free video generator (the owner's account: **100 videos per day,
8 s each**). Result of the check:

- The generator is a **web mini tool** (`https://theresanaiforthat.com/@taaft/video-generator/`,
  labelled "Free · 100 videos per day · Sign-in required · Free commercial use"). TAAFT publishes
  **no developer API** for it: no documented endpoint, no API key, no docs.
- TAAFT's public MCP server (`https://theresanaiforthat.com/mcp/`, what
  `backend/src/aiTools/TaaftClient.ts` talks to) lists 40 tools, all **catalogue look-ups**
  (`search_tools`, `get_tool`, `search_models`, `get_quota`, …). None generates a video.
  `TaaftClient` is read-only and stays a tool finder (`AI_TOOL_FINDER_ENABLED`).
- TAAFT's Terms (updated 2026-12-08) forbid scripts / bots / automated access to the site without
  TAAFT's prior written consent (§2, §8-A, with liquidated damages). Driving the signed-in web
  tool from SINA's server would be exactly that, so no engine was written.

**So no TAAFT engine exists in the router.** If TAAFT gives SINA an official API (or written
consent and an endpoint contract), adding it is one entry in `engines.json` plus a small adapter:
read the key from an env var (e.g. `TAAFT_VIDEO_API_KEY`, never in git), keep it disabled by
default, cap `seconds` at 8, count 100 clips per UTC day per account, and report
`quota` when the day is used up so the router falls through to the next engine (the existing
fallback rule). Owner to-do: ask TAAFT (contact page) for API access.

## Turning it on

1. `VIDEO_ROUTER_ENABLED=true` on the API host (backend env). The frontend needs no rebuild.
2. Keep `VIDEO_AD_GATE_ENABLED` as the business wants (it is independent of the router).
3. Optional: `HF_VIDEO_SPACE` / `HF_VIDEO_TOKEN` (above), `VIDEO_ROUTER_ENGINES=ltx-video-distilled,cogvideox-2b` to pin an order.
4. Smoke test: `GET /api/v1/video/engines` → `enabled:true`; `GET /api/v1/video/health` → stages; then one video
   from `/studio/video` in a normal browser.

## Tests

- `backend/tests/video-router.test.ts`: registry validation, licence rule, own-Space slot and ordering, env
  overrides, argument building, no token or env name in public output, fallback on quota / queue-full / asleep /
  bad output, stop on refusal, health-check skip, 429 vs 503, tickets, and the HTTP ad-gate integration
  (no ad → 403, one ad → one video, replay → 409, failure releases the ad view, ticket single use).
- `frontend/src/video/videoRouter.test.ts`: browser fallback order, picked engine first, refusal stops,
  server fallback with the same ticket, error reporting.

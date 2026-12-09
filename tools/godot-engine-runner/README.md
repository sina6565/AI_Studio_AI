# SINA engine runner — Godot 4 headless (milestone E1)

SINA's **own** engine-tool layer, first server-side engine: **Godot 4.7.2-stable** (standard build, MIT).
Written from scratch for SINA AI STUDIO. Other projects (IvanMurzak Unity/Godot/Unreal-MCP,
Coding-Solo/godot-mcp) were ideas only; no code was copied. RQL and Code-Exec (PolyForm Shield)
are not used, linked or re-implemented. Spec: [`docs/GAME_ENGINE_MCP_DESIGN.md`](../../docs/GAME_ENGINE_MCP_DESIGN.md).

## What is here

| Path | What |
|---|---|
| `sina/sina_ops.gd` | Op interpreter (SceneTree script). Applies a batch of declarative ops from `ops.json` (scene_create, node_add, node_set, node_remove, script_attach, tree_get), saves each touched scene once, writes `result.json`. Never evaluates code from the ops file. |
| `sina/sina_pack.gd` | Low-memory web pack: packs `project.godot` + text scenes + GDScript into `index.pck` with the runtime `PCKPacker` (~90 MB RSS instead of ~700 MB for the editor exporter). |
| `templates/empty_3d`, `templates/empty_2d` | Fresh project templates (gl_compatibility renderer, web-friendly stretch). |
| `vetted/*.gd` | SINA-vetted gameplay scripts: `player_3d`, `follow_camera_3d`, `collectible_3d`, `spinner_3d`, `game_manager` (HUD, win/timeout, and a headless self-test via `-- --sina-autotest`). |
| `web/sina-boot.js`, `web/sina-game.css` | Page loader for the web build. No inline script: config travels in a JSON block, so it runs under a strict CSP. |
| `scripts/fetch-godot.sh` | Downloads the pinned binary + export templates from the official GitHub release, verifies **pinned SHA-512 and the release `SHA512-SUMS.txt`**, keeps only the web template (`web_nothreads_release.zip`, pinned SHA-256). |

TypeScript side: `backend/src/engine/` (tool contract, catalog, workspace, Godot adapter + runner,
log parser, script policy, registry) and `backend/src/game/godot/` (one-prompt game builder).

## Tools (internal, via `ToolRegistry.call`)

`engine.project_create`, `project_inspect`, `project_settings_set` (allowlist), `scene_create`, `node_add`,
`node_set_properties`, `node_remove`, `scene_tree_get`, `script_from_template` (vetted), `script_write`
(model-authored, behind a flag), `script_attach` (+ exported vars), `script_check`, `run_headless`
(+ `selfTest`), `export_web`, `project_package`, `ops_flush`.

Scene edits are queued and applied in **one** Godot launch when an observing tool runs. Every input is
zod-validated; node types and properties come from an allowlist (`backend/src/engine/catalog/nodeTypes.ts`);
network, JavaScript-bridge, editor and GDExtension classes are never allowed.

## One prompt → playable web game

`POST /api/v1/jobs` `{ "type": "game_build", "input": { "prompt": "A neon cyber city where I collect 12 data chips before time runs out" } }`

1. **Plan**: a free text provider (if any) fills a small zod-validated *data* plan; otherwise a
   deterministic keyword planner (English + Persian) does. No model code is executed.
2. **Build** through the tools: project → vetted scripts → arena, walls, obstacles, player, follow camera,
   N pickups, HUD, game manager.
3. **Gates**: `script_check`, then `run_headless` with the self-test (the manager walks the player over every
   pickup; `SINA_AUTOTEST_PASS` must appear), then `export_web`, which also boots the exported `index.pck`
   headless. Any error diagnostic fails the job honestly (non-retryable).
4. **Serve**: `GET /api/v1/game/:jobId/preview-url` → `/api/v1/game/preview/:jobId/:token/`. Per game only
   `index.html` + `index.pck` (~25 KB) are stored; `godot.js` / `godot.wasm` (~40 MB) are shared from
   `GODOT_WEB_DIR`. Preview responses carry `sandbox allow-scripts allow-pointer-lock` (opaque origin, no
   access to the studio's storage), `'wasm-unsafe-eval'`, and CORS `*` so the engine can fetch its files.
   If the disk was wiped, the export is rebuilt from the project files stored on the job (no LLM).
5. **Download**: `GET /api/v1/game/:jobId/project.zip` (open in the Godot 4.7 editor).

Without Godot on the server, the same prompt job falls back to the existing scene-viewer builder.

## Safety

- Scrubbed env (HOME/XDG inside the job dir, fixed PATH, no secrets), `prlimit` (address space, CPU
  seconds, file size, open files), wall-clock timeout + SIGKILL of the process group, 2 MB output cap,
  global concurrency gate (`ENGINE_MAX_CONCURRENCY`, default 1).
- `bubblewrap` when user namespaces exist: `--unshare-all` (no network), private `/tmp` and `/proc`,
  read-only engine, only the job dir writable.
- **Model-authored GDScript** (`engine.script_write`) is off unless `GODOT_ALLOW_MODEL_SCRIPTS=true`.
  Even then it must pass the tokenizer-based policy lint (`scriptPolicy.ts`) and **only runs inside
  bwrap**; without bwrap the call fails closed (`ISOLATION_UNAVAILABLE`). Scripts are tracked by hash:
  anything that is not byte-identical to a vetted template counts as model-authored.
- Workspace: `res://` paths only, `.sina/`, `.godot/`, `addons/`, `project.godot`, `export_presets.cfg`
  protected, no `.gdextension/.so/.dll/.cs`, quotas 50 MB / 500 files / 64 scenes.

## Measured (Godot 4.7.2, 2026-12-09)

| What | Result |
|---|---|
| One-prompt build, end to end (no LLM) | ~2–3 s (script checks ~1.5 s, self-test ~0.3 s, pack+verify ~0.5 s) |
| Godot peak RSS, runtime ops / self-test / pack / pck boot | ~85–100 MB each |
| Godot peak RSS, official editor exporter (`ENGINE_EXPORT_MODE=editor`) | ~650–700 MB → **does not fit 512 MB** |
| Per-game storage | ~25 KB (`index.html` + `index.pck`) + shared 40 MB engine files |
| Web build in Chromium (SwiftShader WebGL2, sandbox CSP) | boots, `SINA_GAME_READY` logged, no script errors |

## Hosting on Render free (512 MB)

- The production image (root `Dockerfile`, Debian slim since the Piper TTS change) now **includes** the
  pinned Godot binary + web engine files (`/opt/godot`, ~180 MB on disk). Build with
  `--build-arg INSTALL_GODOT=false` to leave it out; one-prompt games then use the scene-viewer fallback.
- RAM: one Godot process at a time (`ENGINE_MAX_CONCURRENCY=1`) in pack mode is ~100 MB on top of Node.
  The CI *Docker image* job builds a game inside the image under `--memory=512m` and fails on OOM; see
  its job summary for image size and memory. Never set `ENGINE_EXPORT_MODE=editor` on a 512 MB host.
- Docker's default seccomp profile blocks the user namespaces bwrap needs, so inside containers the
  runner uses `prlimit` only. That is fine for vetted templates; model-authored scripts stay disabled
  there (fail closed) until a host with user namespaces is available.
- The container runs as root today (existing image behaviour); Godot only ever runs SINA's vetted scripts there.

## Local use

```bash
GODOT_HOME=$HOME/.local/share/sina-godot tools/godot-engine-runner/scripts/fetch-godot.sh
cd backend
GODOT_HOME=$HOME/.local/share/sina-godot npx jest tests/engine-godot.integration.test.ts
```

Godot Engine is MIT licensed (© Godot Engine contributors): https://godotengine.org/license/ .

# SINA engine runner — Godot 4 headless (E1 + Phase 1 genres)

SINA's **own** engine-tool layer, first server-side engine: **Godot 4.7.2-stable** (standard build, MIT).
Written from scratch for SINA AI STUDIO. Other projects (IvanMurzak Unity/Godot/Unreal-MCP,
Coding-Solo/godot-mcp) were ideas only; no code was copied. RQL and Code-Exec (PolyForm Shield)
are not used, linked or re-implemented. Spec: [`docs/GAME_ENGINE_MCP_DESIGN.md`](../../docs/GAME_ENGINE_MCP_DESIGN.md).

## What is here

| Path | What |
|---|---|
| `sina/sina_ops.gd` | Op interpreter (SceneTree script). Applies a batch of declarative ops from `ops.json` (scene_create, node_add, node_set, node_remove, script_attach, tree_get), saves each touched scene once, writes `result.json`. Never evaluates code from the ops file. |
| `sina/sina_pack.gd` | Low-memory web pack: packs `project.godot` + text scenes + GDScript (+ vetted library fonts) into `index.pck` with the runtime `PCKPacker` (~90 MB RSS instead of ~700 MB for the editor exporter). |
| `templates/empty_3d`, `templates/empty_2d` | Fresh project templates (gl_compatibility renderer, web-friendly stretch). |
| `vetted/*.gd` | SINA-vetted gameplay scripts, see the table below. Every game manager has a headless self-test (`-- --sina-autotest`). |
| `vetted/sina_media.gd` | Procedural media player: reads `res://media/sina_media.json` (written by `engine.media_generate`), plays sound effects through the `sina_media` group, loops the music, serves sprites; literal paths only. See [`docs/GAME_MEDIA.md`](../../docs/GAME_MEDIA.md). |
| `vetted-legacy/*.gd` | Byte-identical copies of retired templates, used only to recognise older stored games on restore. |
| `assets/fonts/` | Vazirmatn Bold v33.003 (`Vazirmatn-Bold.ttf`, SIL OFL-1.1, licence in `Vazirmatn-OFL.txt`), from the official release https://github.com/rastikerdar/vazirmatn/releases/tag/v33.003 (zip SHA-256 `0a9afd41…54fdb`; the TTF is byte-identical to `fonts/ttf/Vazirmatn-Bold.ttf` at tag v33.003, SHA-256 `f635fdbe…2ae723`). Copied into projects only by `engine.asset_from_library`, pinned in `backend/src/engine/catalog/assets.ts`. |
| `assets/library3d/` | SINA's CC0-only 3D library (Kenney models + sounds, Poly Haven skies, ambientCG PBR maps): `manifest.json` (source, author, licence, SHA-256), `LICENSES/`, `README.md` (asset list). Copied into projects only by `engine.asset3d_place` (catalog id + slot); read at runtime by the vetted `pro_world_3d` / `pro_model_3d` / `pro_fx_3d`. Rebuilt by `scripts/library3d/build_library3d.py`. See docs/GAME_ENGINE_MCP_DESIGN.md §20. |

### Vetted scripts per genre

| Genre | Scripts |
|---|---|
| `arena3d` (E1) | `player_3d`, `follow_camera_3d`, `collectible_3d`, `spinner_3d`, `game_manager` (collect-all, timer, self-test walks onto every pickup), `hud` |
| `platformer2d`, `runner2d` | `player_side_2d` (fixed run speed / jump impulse / gravity, `auto_run` for the runner), `side_game_2d` (rules, lives, checkpoints, HUD, autopilot self-test), `block_2d`, `pickup_2d`, `hazard_2d`, `goal_2d`, `backdrop_2d`, `touch_button`, `hud` |
| `runner3d` (E2) | `runner_player_3d` (3 lanes, jump/slide, keys + swipe, autopilot), `runner_obstacle` (`block`/`low`/`high`), `runner_pickup`, `runner_manager` (HUD, finish, self-test markers), `follow_camera_3d`, `hud` |
| `topdown_shooter2d` | `player_top_2d`, `shooter_game_2d` (waves, flow-field enemies, bullets, auto-aim, health, turret self-test), `block_2d`, `backdrop_2d`, `touch_button`, `hud` |

Shared: `hud.gd` loads the bundled font (Persian shaping via Godot's HarfBuzz/ICU text server, RTL
direction, Persian digits); `touch_button.gd` is a multi-touch on-screen button that presses one of a fixed
set of input actions; `backdrop_2d.gd` draws a seeded parallax sky (stars, hills, dunes, waves, skyline)
without textures. All 2D visuals are drawn in code (`_draw`), so a game needs no image files.

Every genre also gets `soak_probe` (Phase 2) as a `Soak` node: inert in normal play; with
`-- --sina-soak --sina-soak-seed=N --sina-soak-frames=F` it plays the game with seeded random + scripted
inputs (keyboard actions, touches on the on-screen buttons, restarts from the end screen), checks NaN
positions, level bounds, softlocks and physics stalls, and prints `SINA_SOAK_PASS` / `SINA_SOAK_FAIL
reason=…` / `SINA_SOAK_STATS …`. State survives scene reloads through static variables. See
docs/GAME_CREATION.md → "Soak test".
| `web/sina-boot.js`, `web/sina-game.css` | Page loader for the web build. No inline script: config travels in a JSON block, so it runs under a strict CSP. |
| `scripts/fetch-godot.sh` | Downloads the pinned binary + export templates from the official GitHub release, verifies **pinned SHA-512 and the release `SHA512-SUMS.txt`**, keeps only the web template (`web_nothreads_release.zip`, pinned SHA-256). |

TypeScript side: `backend/src/engine/` (tool contract, catalog, workspace, Godot adapter + runner,
log parser, script policy, registry) and `backend/src/game/godot/` (one-prompt game builder).

## Tools (internal, via `ToolRegistry.call`)

`engine.project_create`, `project_inspect`, `project_settings_set` (allowlist), `scene_create`, `node_add`,
`node_set_properties`, `node_remove`, `scene_tree_get`, `script_from_template` (vetted), `asset_from_library`
(vetted, SHA-256 pinned binary assets such as the font), `media_generate` (SINA procedural sound effects,
music loop and sprites from parameters only; the adapter records each file's hash), `script_write`
(model-authored, behind a flag), `script_attach` (+ exported vars), `script_check`, `run_headless`
(+ `selfTest`, or `soak: { seed, frames, exportedPack, screenshots }` to soak the exported pack), `export_web`, `project_package`, `ops_flush`.

Scene edits are queued and applied in **one** Godot launch when an observing tool runs. Every input is
zod-validated; node types and properties come from an allowlist (`backend/src/engine/catalog/nodeTypes.ts`);
network, JavaScript-bridge, editor and GDExtension classes are never allowed.

## One prompt → playable web game

`POST /api/v1/jobs` `{ "type": "game_build", "input": { "prompt": "A neon cyber city where I collect 12 data chips before time runs out" } }`

Genres: `arena3d` (default), `platformer2d`, `topdown_shooter2d`, `runner2d`, `runner3d` — chosen from English/Persian
keywords or by the model plan. Full user-facing description: [`docs/GAME_CREATION.md`](../../docs/GAME_CREATION.md).

1. **Plan**: a free text provider (if any) fills a small zod-validated *data* plan; otherwise a
   deterministic keyword planner (English + Persian) does. No model code is executed. In-game text may be
   English or Persian (strict character allowlist, no control/BiDi characters).
2. **Layout** (2D genres): `backend/src/game/godot/levels2d.ts` generates the level from the seed
   `jobId:title` and validates it before Godot starts — platformer/runner jumps are simulated frame by frame
   with the vetted physics and autopilot (with ±4 px timing slack); shooter spawns must be reachable on the
   game's navigation grid.
3. **Build** through the tools: project → vetted scripts → font (`asset_from_library`) → nodes (platforms,
   hazards, pickups, goal, player, camera, HUD, touch buttons, game manager; or the 3D arena).
4. **Gates**: `script_check`, then `run_headless` with the self-test (`SINA_AUTOTEST_PASS` must appear; 2D
   managers print `SINA_AUTOTEST_FAIL <reason>` otherwise), then `export_web`, which also boots the exported
   `index.pck` headless. Any error diagnostic fails the job honestly (non-retryable).
4. **Serve**: `GET /api/v1/game/:jobId/preview-url` → `/api/v1/game/preview/:jobId/:token/`. Per game only
   `index.html` + `index.pck` (~25 KB) are stored; `godot.js` / `godot.wasm` (~40 MB) are shared from
   `GODOT_WEB_DIR`. Preview responses carry `sandbox allow-scripts allow-pointer-lock` (opaque origin, no
   access to the studio's storage), `'wasm-unsafe-eval'`, and CORS `*` so the engine can fetch its files.
   If the disk was wiped, the export is rebuilt from the project files stored on the job (no LLM); the font
   is copied again from `assets/` (listed in the stored `sina_assets.json`), and scripts are trusted only when
   byte-identical to a current or retired vetted template.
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
- Procedural media: `engine.media_generate` takes parameters only (seed, genre, mood, flags, volumes,
  palette); SINA's generator writes `res://media/*.wav|png` and the adapter records their SHA-256 in
  `meta.json`. The packer ships a `.wav`/`.png` only under `res://media/` with a matching hash.
- Binary assets: agents cannot write fonts or other binaries. `engine.asset_from_library` copies only
  files listed in `catalog/assets.ts` after checking their SHA-256, and the low-memory packer refuses any
  `.ttf` that is not byte-identical to a library file (`ASSET_NOT_VETTED`).
- Node allowlist change in Phase 1: `Camera2D` may additionally set `position_smoothing_enabled`,
  `position_smoothing_speed` and `limit_left/top/right/bottom` (view settings only). No node types added.

## Measured (Godot 4.7.2, 2026-12-09)

| What | Result |
|---|---|
| One-prompt build, end to end (no LLM) | ~2–3 s (script checks ~1.5 s, self-test ~0.3 s, pack+verify ~0.5 s) |
| Godot peak RSS, runtime ops / self-test / pack / pck boot | ~85–100 MB each |
| Godot peak RSS, official editor exporter (`ENGINE_EXPORT_MODE=editor`) | ~650–700 MB → **does not fit 512 MB** |
| Per-game storage | ~25 KB (`index.html` + `index.pck`) + shared 40 MB engine files |
| Web build in Chromium (SwiftShader WebGL2, sandbox CSP) | boots, `SINA_GAME_READY` logged, no script errors |

### Phase 1 genres (Godot 4.7.2 arm64 sandbox, 2026-12-09)

| What | Result |
|---|---|
| One-prompt build per genre (no LLM) | 2.4–3.6 s (script checks 1.5–2.0 s, self-test 0.27–0.9 s, pack+verify ~0.6 s, 2D layout generation ≤0.6 s) |
| Godot peak RSS (self-test / pack boot) | 96–99 MB |
| Per-game own files | ~150–170 KB (`index.pck` incl. the 120 KB font) |
| Self-test sweep, 16 builds across 3 genres × 3 difficulties + 7 E2E prompts (EN + FA) | all `SINA_AUTOTEST_PASS`; Godot frame count within 1 frame of the TypeScript simulation |
| Web builds in Chromium (headless shell, SwiftShader, sandbox CSP) | Persian runner + Persian shooter + English platformer boot, `SINA_HUD_READY font=true`, no script errors; Persian HUD shaped RTL with Persian digits; emulated touch reveals the buttons and holding "right" moves the character |
| Editor exporter (`ENGINE_EXPORT_MODE=editor`) on a Persian 2D game | works (font loaded through the imported resource), but still ~685 MB RSS → not for 512 MB hosts |

## Hosting on Render free (512 MB)

- The full production image (`deploy/full/Dockerfile`, Debian slim since the Piper TTS change) now **includes** the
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
Vazirmatn is © 2015 The Vazirmatn Project Authors, SIL Open Font License 1.1 (`assets/fonts/Vazirmatn-OFL.txt`);
the licence travels inside every game project (`res://fonts/Vazirmatn-OFL.txt`).

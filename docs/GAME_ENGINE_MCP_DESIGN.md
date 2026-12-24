# SINA Engine Tool Layer (Game Engine MCP) — Implementation Spec

**Status:** E1 implemented (2026-12-09, see §15). E2 in progress: data-plan repair loop (§17), genre framework (§18), agent tool-calling loop (§19).
**Date:** 2026-12-08
**Owner decision (2026-12-08):** SINA builds its **own** engine-tool / MCP layer from scratch. Third-party projects below were studied **for ideas only**. No code, schema text, tool definitions or file layouts were copied from them.

Every statement below is tagged:

- **[VERIFIED]** — checked in this session by reading a file, a LICENSE, or running a command (the command and result are given).
- **[ASSUMED]** — believed true but not yet proven; each one names how it will be verified.

---

## 1. Goal

Give SINA's game agents a typed, sandboxed set of **engine tools** so the agent can build a real game project step by step and check its own work:

```
prompt → plan → create project → create scene → add nodes → write + attach scripts
       → script check → headless run → tests → (screenshot) → repair loop → package / export
```

The same tool contract must work across engines through adapters. The first adapter is **Godot 4, run headless on Linux, server-side, free**. Phaser and Three.js/R3F stay as browser runtimes behind the same interface. Unity and Unreal come later only as a **"connect your own editor"** Plus feature, on the user's own machine and license.

## 2. What exists in this repo today

| Area | Current state | Evidence |
|---|---|---|
| 2D browser game | Phaser **4.2.1**. A zod-validated `PlayableGameDefinition` (20×15 tile map, fixed rules). The LLM produces data, not code. | [VERIFIED] `backend/src/game/PlayableGameDefinition.ts`, `frontend/package.json` (`"phaser": "4.2.1"`) |
| 3D browser game | Three.js `^0.170`, R3F `^8.18`, Drei. `GroqBrowserSceneAgent` turns a brief into a zod-validated JSON scene manifest. The model is never executed. | [VERIFIED] `backend/src/game3d/GroqBrowserSceneAgent.ts`, `browserSceneTypes.ts`, `api/routes/game3d.ts` (`POST /design`, needs `GROQ_ENABLED`) |
| Godot 4 | **Template only**: `project.godot` (gl_compatibility), `main.tscn`, `main.gd`, `player_controller.gd`, plus a README describing a worker HTTP contract. There is no runner code, no server and no CI job. | [VERIFIED] `tools/godot4-room-worker/` |
| UE5 | `UnrealEngine5Adapter` calls an owner-operated Blender/UE5 worker (`UE5_WORKER_URL`). It has never been run against a real UE5. | [VERIFIED] `backend/src/game3d/UnrealEngine5Adapter.ts`, `docs/3D_GAME_ROOM_PIPELINE.md` ("not yet been run") |
| MCP | `POST /api/v1/mcp`: JSON-RPC, JWT, **read-only** (6 `sina_*` tools), protocol `2025-11-25`. | [VERIFIED] `backend/src/mcp/router.ts`, `docs/integrations/SINA_MCP_SERVER.md` |
| Job types | `game_creation`, `game_build`, `game_3d_preview`, `game_3d_build`, … | [VERIFIED] `backend/src/types/index.ts` |
| Backend image | `node:24-alpine` (musl). | [VERIFIED] `Dockerfile` (at the time; now `deploy/full/Dockerfile`, Debian slim) |
| Hosting | Render free plan, Frankfurt, spins down after 15 min idle. | [VERIFIED] `render.yaml` |
| Policy | "Never execute model-generated JS/Python/shell/Blueprint directly." Free-only. | [VERIFIED] `docs/3D_BROWSER_RUNTIME_AND_AGENT_INTEGRATION.md` |

**Gap:** no engine runs server-side today, and no agent can create, run, test and repair a native project.

## 3. Ideas learned from prior art (study only)

These are general patterns. They are described in our own words, and none of their code or text is reused.

1. **Few tools plus a query layer beats hundreds of tools.** One study subject keeps about 20 MCP tools per engine and puts breadth into a generic object-graph query/mutate language. *SINA takeaway:* keep a small, stable verb set (`node_add`, `node_set_properties`, …) that is driven by an allowlisted node-type/property catalog. **We do not build or imitate a reflection query language** (see §9).
2. **Closed loop is the product.** The value comes from compile/run → read errors → fix → re-run, plus screenshots so the agent can "see". *SINA takeaway:* the repair loop is a first-class orchestrator stage with budgets (§7).
3. **Headless subprocess per operation** (pattern seen in an MIT Godot MCP server): the server launches the Godot binary with a bundled operations script for scene edits and captures debug output from runs. *SINA takeaway:* our own op-interpreter GDScript, with **batched** ops per launch (§5.2).
4. **Editor plugin + local bridge** for Unity/Unreal (an editor-side plugin talks to an out-of-process MCP host over localhost). *SINA takeaway:* the same shape later for "connect your own editor", with our own plugin code.
5. **Token economy.** CLI-style terse outputs, truncated logs and structured diagnostics cut agent tokens a lot. *SINA takeaway:* every tool returns structured JSON with capped logs.

## 4. Architecture

```
            ┌───────────── SINA Orchestrator (existing) ─────────────┐
 user ──►   │  GameBuildPipeline (new stage set, job type            │
 prompt     │  `game_engine_build`)                                  │
            │    Planner ─► GameAgent (LLM, provider pool)           │
            │                 │  tool calls (JSON)                   │
            │                 ▼                                      │
            │        EngineToolRegistry (zod schemas, quotas, audit) │
            │                 │                                      │
            │      ┌──────────┼────────────┬──────────────────┐      │
            │      ▼          ▼            ▼                  ▼      │
            │  GodotAdapter  WebR3FAdapter WebPhaserAdapter  ExternalEditorAdapter
            │      │          (manifest)   (definition)       (Plus, later)
            └──────┼─────────────────────────────────────────────────┘
                   ▼  HTTPS + bearer (or local spawn in dev/CI)
         ┌──────── sina-godot-worker (separate container) ────────┐
         │ ProjectWorkspace (per job dir, quotas)                  │
         │ GodotRunner ─► godot --headless --path <ws> --script   │
         │                res://.sina/sina_ops.gd -- <ops.json>    │
         │ LogParser · ScriptPolicy lint · Artifact store          │
         └─────────────────────────────────────────────────────────┘
```

Rules:

- **One orchestrator.** This extends the existing Orchestrator, Agent Registry and Provider Pool. No second agent framework.
- **Tools are internal first.** The agent calls `EngineToolRegistry` in-process. Exposing the tools on the public MCP endpoint (`/api/v1/mcp`) comes later (E5), with write scopes, per-tool approval and audit, because that endpoint is read-only today.
- **Adapters own engine specifics.** Tool schemas are engine-neutral where possible. An adapter declares `capabilities` and returns `UNSUPPORTED_CAPABILITY` for tools it lacks.

### 4.1 Adapter interface (TypeScript, to create)

```ts
export type EngineId = 'godot4' | 'web_r3f' | 'web_phaser' | 'external_editor';

export interface EngineAdapter {
  readonly id: EngineId;
  readonly capabilities: ReadonlySet<EngineToolName>;
  health(): Promise<{ ok: boolean; engineVersion?: string; detail?: string }>;
  call<N extends EngineToolName>(
    name: N,
    input: EngineToolInput<N>,
    ctx: EngineCallContext,          // userId, jobId, projectId, deadline, budget
  ): Promise<EngineToolResult<N>>;
}
```

## 5. Godot headless runner

### 5.1 Facts established now

| # | Fact | Status |
|---|---|---|
| G1 | Godot **4.7.2-stable** is the latest release (`release_latest_get godotengine/godot`). Linux x86_64 and arm64 builds are published. | [VERIFIED] |
| G2 | The Linux binary runs headless (`--headless`). Its only shared-library deps are libc, libm, libpthread, libdl and librt, so **no X/GL libraries are needed for headless**. | [VERIFIED] `ldd` on the arm64 build in the sandbox |
| G3 | `--headless --path <proj> --import` on the repo template exits 0. | [VERIFIED] |
| G4 | A `SceneTree` script run with `--headless --script` can build nodes (Node3D, CSGBox3D with collision, Camera3D, DirectionalLight3D), attach a `.gd` script, `PackedScene.pack` and `ResourceSaver.save` a valid `.tscn`. The result was read back correctly, exit 0, ~0.33 s wall. | [VERIFIED] probe script (SINA-authored) |
| G5 | `--check-only --script <file>` exits **1** on a GDScript parse error, prints `SCRIPT ERROR: Parse Error … (res://file:line)`, and exits 0 on a valid file. | [VERIFIED] |
| G6 | Running a scene headless (`--quit-after N <scene>`) with a **runtime** error prints `SCRIPT ERROR: Invalid call…` but still **exits 0**. The runner must parse output and cannot rely on the exit code. | [VERIFIED] |
| G7 | At exit, headless runs print noise lines such as `ERROR: N RID allocations … leaked at exit` and `resources still in use at exit`. The log parser must classify these as non-fatal. | [VERIFIED] |
| G8 | Peak RSS is about **94 MB** for a build-scene run and for a 120-frame play run of a small scene, which took ~1.2 s wall. | [VERIFIED] sandbox, 2 vCPU |
| G9 | The `headless` display driver supports only the `dummy` renderer. `--write-movie` with `--display-driver headless --rendering-driver opengl3` **crashes**. Screenshots therefore need `x11` + Xvfb + Mesa (llvmpipe) with the `opengl3` / gl_compatibility renderer. | [VERIFIED] crash; [ASSUMED] the Xvfb path works. Verify in E3 on `ubuntu-latest` CI. |
| G10 | The official binaries are glibc, and the backend image is Alpine/musl. | [VERIFIED]. [ASSUMED] Godot will not run on Alpine without glibc compat, so use a Debian-slim worker image. |
| G11 | Web export needs the matching export-templates package (`.tpz`) and a web preset. | [ASSUMED]. Verify in E3. |
| G12 | Godot on Render free (512 MB RAM) can run ~2 concurrent jobs. | [ASSUMED] from G8. Verify with a staging load test. |

Pinned download used in this session (x86_64, for CI). The SHA-256 below was computed from the downloaded asset. CI must also check it against the official `SHA512-SUMS.txt` release asset.

```
https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_linux.x86_64.zip
sha256 cadd3204e728a35d3f13adb7fd0d7902636b79f6b95c40c265eb73b6c35329e4
```

Use the **standard** build (GDScript only). The .NET/mono build is out of scope, which also keeps the runtime free of an embedded C# compiler.

### 5.2 Execution model

- **One Godot process per batch, not per op.** Each process costs ~0.3 s or more (G4), so a tool call that edits the scene is queued, and the runner flushes the batch at the next "observing" tool (`scene_tree_get`, `script_check`, `run_headless`, `test_run`, `screenshot`, `package`) or at the end of the agent turn.
- **Op interpreter**: `res://.sina/sina_ops.gd`, written by SINA and copied into every workspace and protected from agent writes. It reads `ops.json` (path passed after `--`), applies ops in order against loaded `PackedScene`s, saves, and writes `result.json` with per-op status. stdout is used only for logs.
- **Commands** (all with `--headless --path <ws>`; the workspace root is the only project path ever passed):
  - import: `--import`
  - apply ops: `--script res://.sina/sina_ops.gd -- --in <ops.json> --out <result.json>`
  - check: `--check-only --script res://<file>`, once per changed script (exit code reliable, G5)
  - run: `--quit-after <frames> [--fixed-fps 60] res://<scene>`
  - test: `--script res://.sina/sina_test_runner.gd -- --spec <tests.json> --out <report.json>`
- **Log parser** (`logParser.ts`):
  - `SCRIPT ERROR:` + following `at: … (res://path:line)` → diagnostic `{severity:'error', file, line, message}`
  - `ERROR:` → error, unless it matches the shutdown-noise allowlist (G7) → `info`
  - `WARNING:` → warning
  - Any error diagnostic during `run_headless` means `ok:false`, even when the exit code is 0 (G6).
  - Logs are truncated to 16 KB (head 4 KB + tail 12 KB) in tool output. The full log is stored as an artifact.

### 5.3 Workspace

- Per job: `${ENGINE_WORK_ROOT}/<userId>/<projectId>/` with the Godot project at its root. Fresh projects come from SINA templates (`empty_3d`, `empty_2d`, and `room_3d` from `tools/godot4-room-worker/project-template`).
- Every agent path is a `res://` path. It is normalized, must stay under the workspace, and must not touch `res://.sina/`, `res://.godot/`, `project.godot` (changed only via `project_settings_set` with an allowlist) or `addons/`.
- Allowed file types to write: `.tscn`, `.tres`, `.gd`, `.png`, `.jpg`, `.webp`, `.ogg`, `.wav`, `.glb`, `.json`, `.txt`. **Rejected:** `.gdextension`, `.so`, `.dll`, `.dylib`, `.cs`, `.csproj`, `.import` edits, and anything under `addons/`.
- Quotas: 50 MB per project, 500 files, 512 KB per script, 64 scenes.

## 6. Tool catalog (engine-neutral contract)

All tools take `projectId` (string, SINA project id, ownership checked against the JWT user). All return `{ ok: boolean, data?, diagnostics?: Diagnostic[], error?: { code, message } }`.

```ts
type Diagnostic = { severity: 'error'|'warning'|'info'; message: string;
                    file?: string; line?: number; nodePath?: string; source: 'engine'|'policy'|'schema'|'test' };
type ResPath = string;   // /^res:\/\/(?!\.sina\/|\.godot\/|addons\/)[A-Za-z0-9_\-\/\.]{1,200}$/
type Vec3 = [number, number, number];
```

| Tool | Input (zod) | Output `data` | Godot | R3F / Phaser |
|---|---|---|---|---|
| `engine.project_create` | `{ engine: EngineId, template: 'empty_3d'\|'empty_2d'\|'room_3d', name: string(1..80) }` | `{ projectId, engineVersion, mainScene: ResPath, files: ResPath[] }` | E1 | E4 (wraps manifest/definition) |
| `engine.project_inspect` | `{ projectId }` | `{ mainScene, scenes: ResPath[], scripts: ResPath[], resources: ResPath[], sizeBytes, fileCount }` | E1 | E4 |
| `engine.project_settings_set` | `{ projectId, settings: Record<AllowedSettingKey, string\|number\|boolean> }` (allowlist: `application/config/name`, `application/run/main_scene`, `display/window/size/*`, `physics/3d/default_gravity`, `input/*` actions) | `{ applied: string[] }` | E1 | E4 |
| `engine.scene_create` | `{ projectId, path: ResPath(.tscn), rootType: AllowedNodeType, rootName: string }` | `{ path }` | E1 | E4 |
| `engine.node_add` | `{ projectId, scenePath, parentPath: string (default "."), type: AllowedNodeType, name: /^[A-Za-z_][A-Za-z0-9_]{0,63}$/, properties?: PropertyMap, transform?: { position?: Vec3, rotationDegrees?: Vec3, scale?: Vec3 } }` | `{ nodePath }` | E1 | E4 (entity add) |
| `engine.node_set_properties` | `{ projectId, scenePath, nodePath, properties: PropertyMap }` | `{ applied: string[], rejected: {key, reason}[] }` | E1 | E4 |
| `engine.node_remove` | `{ projectId, scenePath, nodePath }` | `{ removed: number }` | E1 | E4 |
| `engine.scene_instance` | `{ projectId, scenePath, parentPath, childScene: ResPath, name }` | `{ nodePath }` | E2 | — |
| `engine.scene_tree_get` | `{ projectId, scenePath, depth?: 1..16 (default 6) }` | `{ tree: { name, type, path, script?, children[] } }` | E1 | E4 |
| `engine.script_write` | `{ projectId, path: ResPath(.gd), source: string(≤512 KB) }` | `{ path, policy: { ok, violations: Diagnostic[] } }`. Not saved if the policy fails. | E1 | — (no code in web tiers) |
| `engine.script_attach` | `{ projectId, scenePath, nodePath, scriptPath: ResPath }` | `{ nodePath, scriptPath }` | E1 | — |
| `engine.script_check` | `{ projectId, paths?: ResPath[] }` (default: all changed) | `{ checked: number }` + diagnostics | E1 | E4 (schema validate) |
| `engine.run_headless` | `{ projectId, scenePath?: ResPath, frames: 1..3600 (default 300), fixedFps?: 30\|60, timeoutMs: 1000..60000 (default 20000) }` | `{ exitCode, timedOut, durationMs, peakRssMb?, logArtifact, logExcerpt }` + diagnostics | E1 | E4 (Playwright smoke) |
| `engine.test_run` | `{ projectId, scenePath, frames: 1..3600, inputs?: { frame, action, pressed }[], assertions: Assertion[] (≤50) }` | `{ passed, failed, results: { id, ok, actual?, message? }[] }` | E2 | E4 |
| `engine.screenshot` | `{ projectId, scenePath, frame: 1..600 (default 30), cameraPath?: string, width: 320..1920, height: 180..1080 }` | `{ artifactUrl, sha256, width, height }` | E3 | E4 (Playwright) |
| `engine.export_web` | `{ projectId, preset: 'web_default' }` | `{ artifactUrl, sizeBytes, files }` | E3 | E4 (Vite build) |
| `engine.project_package` | `{ projectId }` | `{ artifactUrl (zip), sha256, sizeBytes, manifest }` | E1 | E4 |

`Assertion` (declarative only, no code):

```ts
type Assertion =
 | { id; kind: 'node_exists';  nodePath }
 | { id; kind: 'property_eq';  nodePath; property: AllowedProperty; value: Json; atFrame? }
 | { id; kind: 'position_within'; nodePath; min: Vec3; max: Vec3; atFrame? }
 | { id; kind: 'signal_emitted'; nodePath; signal: string; byFrame }
 | { id; kind: 'no_script_errors' }
 | { id; kind: 'group_count';  group: string; op: 'eq'|'gte'|'lte'; value: number; atFrame? };
```

**`AllowedNodeType` (E1 catalog):** Node, Node2D, Node3D, Camera2D, Camera3D, DirectionalLight3D, OmniLight3D, SpotLight3D, WorldEnvironment, MeshInstance3D, CSGBox3D, CSGSphere3D, CSGCylinder3D, CSGCombiner3D, StaticBody3D, RigidBody3D, CharacterBody3D, Area3D, CollisionShape3D, StaticBody2D, CharacterBody2D, Area2D, CollisionShape2D, Sprite2D, AnimatedSprite2D, TileMapLayer, Label, Button, Control, CanvasLayer, Timer, AudioStreamPlayer, AudioStreamPlayer3D, AnimationPlayer, NavigationRegion3D, NavigationAgent3D, GPUParticles3D, GPUParticles2D.
**Never allowed:** HTTPRequest, HTTPClient, TCP/UDP/WebSocket/WebRTC/ENet peers, JavaScriptBridge, any GDExtension class, EditorPlugin, and any custom `class_name` that resolves to one of these.

`PropertyMap` values: number, boolean, string, `Vec2`/`Vec3`, `{color:"#RRGGBB[AA]"}`, `{resource:"res://…"}` (must exist in the workspace), or `{shape:'box'|'sphere'|'capsule', size…}` for collision shapes and primitive meshes. Unknown properties are rejected with a reason, never silently ignored.

## 7. Compile / test / repair loop

```
for iteration in 1..MAX_REPAIR (default 3):
    flush ops → script_check → run_headless → test_run (if acceptance tests exist)
    if no error diagnostics and all assertions pass: break (success)
    feed GameAgent: failing diagnostics (deduped, ≤40), failing assertions,
                    scene_tree_get excerpt, previous diff summary
    GameAgent emits new tool calls (scoped to files named in diagnostics where possible)
stop when: success | MAX_REPAIR hit | job budget hit (tokens, wall time 10 min, 60 tool calls)
         | same diagnostic set twice in a row (no progress)
```

- **Acceptance tests come from the plan**, written by the Planner as `Assertion[]` before any code. For example, the player exists, the camera exists, no script errors over 300 frames, and the player moves when `move_right` is pressed for 30 frames.
- Every iteration is saved on the Job (diagnostics, artifacts, durations) for the Jobs page and QA.
- A failure after the loop is reported honestly, with the last diagnostics. The user never sees "done" unless the gates pass.

## 8. Sandboxing and security

Model-authored GDScript **is** executed by Godot during `run_headless`/`test_run`. This changes the current repo policy ("never execute model-generated code") for this one engine tier. **The owner must approve this policy change** before E1 ships to users. Until then E1 runs in CI and dev only. The defence is layered:

1. **Static policy lint (`scriptPolicy.ts`, before save):**
   - Deny identifiers and calls: `OS.execute`, `OS.execute_with_pipe`, `OS.create_process`, `OS.create_instance`, `OS.shell_open`, `OS.shell_show_in_file_manager`, `OS.kill`, `OS.get_environment`, `OS.set_environment`, `OS.read_string_from_stdin`, `JavaScriptBridge`, `HTTPRequest`, `HTTPClient`, `StreamPeerTCP`, `TCPServer`, `PacketPeerUDP`, `UDPServer`, `WebSocketPeer`, `WebRTC*`, `ENetMultiplayerPeer`, `GDExtensionManager`, `ProjectSettings.save*`, `EditorInterface`, `Engine.get_singleton` with a non-literal name, `ClassDB.instantiate` with a non-literal argument, and `load`/`preload`/`ResourceLoader`/`FileAccess`/`DirAccess` with a non-literal path or any path not starting with `res://` or `user://`.
   - Deny `res://.sina/` and `res://addons/` paths, `set_script` on non-literal scripts, `Expression` and `str_to_var` on untrusted strings, `call`/`callv` with non-literal method names, and `@tool` scripts.
   - Size and complexity caps: ≤512 KB per file, ≤2,000 lines, ≤200 scripts.
   - The lint is a fast safety net, not a guarantee. It is backed by layers 2–4.
2. **Process limits (GodotRunner):** non-root UID; scrubbed env (only `HOME=<ws>/.home`, `XDG_*` under the workspace, `PATH=/usr/bin:/bin`, no SINA secrets); `prlimit` with `RLIMIT_AS`=1.5 GB, `RLIMIT_CPU`=timeout+5 s, `RLIMIT_FSIZE`=50 MB, `RLIMIT_NOFILE`=256, `RLIMIT_NPROC`=64; wall-clock timeout followed by SIGKILL of the process group; `--path` pinned to the workspace; stdout/stderr capped at 2 MB.
3. **Isolation:** Godot runs in a **separate worker container** (`sina-godot-worker`, Debian-slim) that holds **no** DB, JWT or provider secrets, only `ENGINE_WORKER_TOKEN`. Inside the worker, wrap each run with `bwrap --unshare-all --die-with-parent` (no network, private /tmp, read-only engine, bind-mount only the job workspace) **when user namespaces are available**. [ASSUMED] that Render allows unprivileged user namespaces. Verify with the E1 staging probe. If not, network egress cannot be blocked there and layers 1, 2 and 4 must carry the load. Do not offer generated-script games publicly until egress isolation is verified or the worker moves to a host that allows it.
4. **Output handling:** artifacts are scanned (type, size, zip-bomb limits) before serving. Web exports are served from a separate sandboxed origin, never the app origin.
5. **Audit:** every tool call is logged with `{userId, jobId, tool, inputHash, durationMs, ok}`. Inputs containing scripts are stored as artifacts, not log lines.
6. **Quotas (Free vs Plus):** the engine builder is a **Plus** feature per the business model. Per user: 3 concurrent jobs per worker cap, 30 runs per job, 10 min per job.

## 9. License matrix

Verdicts are for SINA AI STUDIO, a **commercial product that competes with AI game-dev tools**.

| Component | License (checked from the actual file) | Source | Verdict for SINA |
|---|---|---|---|
| IvanMurzak/Unity-MCP (plugin) | Apache-2.0 (`LICENSE`, © 2025 Ivan Murzak) | https://github.com/IvanMurzak/Unity-MCP/blob/main/LICENSE | Ideas only (owner decision). **Also vendors Code-Exec source under PolyForm Shield** in `Editor/Scripts/CodeExec/` (`VENDORED.md`, `THIRD-PARTY-NOTICES.md`) and depends on RQL, so the plugin as shipped is **not** purely Apache. **Do not bundle, redistribute or depend on it.** |
| IvanMurzak/Godot-MCP | Apache-2.0 (`LICENSE`) | https://github.com/IvanMurzak/Godot-MCP/blob/main/LICENSE | Ideas only. Its install docs require NuGet `com.IvanMurzak.Rql` and `com.IvanMurzak.CodeExec` (PolyForm Shield). **Do not use.** |
| IvanMurzak/Unreal-MCP | Apache-2.0 (`LICENSE`) | https://github.com/IvanMurzak/Unreal-MCP/blob/main/LICENSE | Ideas only. `UnrealMCP/ThirdPartyNotices.txt` states that RQL and Code-Exec are bundled under "PolyForm Shield License 1.0.0 (NOT Apache-2.0)". **Do not use.** |
| IvanMurzak/ai-game-dev-plugin | Apache-2.0 (`LICENSE`) | https://github.com/IvanMurzak/ai-game-dev-plugin/blob/main/LICENSE | Ideas only. It is a client plugin for their hosted service and has no value to SINA. |
| IvanMurzak/GameDev-MCP-Server | Apache-2.0 (`LICENSE`, © 2026), no PolyForm references found | https://github.com/IvanMurzak/GameDev-MCP-Server/blob/main/LICENSE | Ideas only (owner decision). |
| IvanMurzak/RQL | **PolyForm Shield 1.0.0** (`LICENSE.md`) | https://github.com/IvanMurzak/RQL/blob/main/LICENSE.md | **Prohibited.** SINA is a competing product. Do not use, link, vendor, port or re-implement from its code, grammar or docs. |
| IvanMurzak/Code-Exec | **PolyForm Shield 1.0.0** (`LICENSE.md`) | https://github.com/IvanMurzak/Code-Exec/blob/main/LICENSE.md | **Prohibited**, as above. |
| PolyForm Shield 1.0.0 text | — | https://polyformproject.org/licenses/shield/1.0.0 | Non-compete licence, incompatible with SINA's product. |
| Coding-Solo/godot-mcp | MIT (`LICENSE`, © 2025 Solomon Elias) | https://github.com/Coding-Solo/godot-mcp/blob/main/LICENSE | Legally reusable with notice, but **ideas only** by owner decision. SINA writes its own runner. |
| Godot Engine | MIT (`LICENSE.txt`, © Godot Engine contributors) | https://github.com/godotengine/godot/blob/master/LICENSE.txt , https://godotengine.org/license/ | **Allowed.** Free to run server-side and to ship in exported games. Keep the Godot and third-party notices in exports (`Engine.get_license_text()` / `COPYRIGHT.txt`). |
| Three.js / R3F | MIT | https://threejs.org/license/ (already recorded in repo ADR) | Allowed. Already in use. |
| Phaser | MIT (`LICENSE.md`, © 2026 Richard Davey, Phaser Studio Inc.) | https://github.com/phaserjs/phaser/blob/master/LICENSE.md | Allowed. Already in use. |
| Vazirmatn font v33.003 (Phase 1) | SIL OFL-1.1 (`OFL.txt` at tag v33.003, © 2015 The Vazirmatn Project Authors, no Reserved Font Name) | https://github.com/rastikerdar/vazirmatn/releases/tag/v33.003 | **Allowed.** Bundled unmodified (Bold TTF) with its licence in `tools/godot-engine-runner/assets/fonts/`; the licence file is copied into every game project. Not sold on its own. |
| Unity Editor | Proprietary. Batch mode needs an activated licence. Unity's Additional Terms say third-party service providers may not run the Editor "on … the cloud or a remote server and transmitted over the Internet" except as permitted. | https://unity.com/legal/editor-terms-of-service/software , https://github.com/Unity-Technologies/TermsOfService/blob/d7b5909/Unity%20Software%20Additional%20Terms.md , https://docs.unity3d.com/Manual/ManagingYourUnityLicense.html | **Not server-side.** Only as "connect your own editor" on the user's own machine and licence (E5+), with our own plugin. Legal review before launch. |
| Unreal Engine | Proprietary EULA | https://www.unrealengine.com/en-US/eula | [ASSUMED] SINA hosting the UE Editor as a service for users is not permitted without a custom agreement, and royalties apply to users' shipped games. **Not server-side.** Use "connect your own editor" only. Legal review before launch. |

Clean-room rule for contributors: **do not open RQL or Code-Exec sources or docs while implementing E1–E5.** Tool names and schemas in §6 were written from SINA's needs and Godot's own API.

## 10. Engines: server-side or not

| Engine | Server-side for free? | Why |
|---|---|---|
| Godot 4 (standard) | **Yes**, verified locally (G2–G8) | MIT, single static-ish binary, headless, ~94 MB RSS on small scenes |
| Three.js / R3F | Yes (browser runtime; server only validates and builds the bundle) | MIT, already in repo |
| Phaser | Yes (same) | MIT, already in repo |
| Unity | **No** | Licence activation per seat. Terms restrict cloud hosting for third parties. |
| Unreal | **No** | EULA, ~tens of GB install, GPU/editor, no free hosting fit |

## 11. Phased plan

| Milestone | Scope | Effort (1 dev) | Exit gate |
|---|---|---|---|
| **E1 — Godot runner + core tools** | §12 below. Tools: `project_create`, `project_inspect`, `project_settings_set`, `scene_create`, `node_add`, `node_set_properties`, `node_remove`, `scene_tree_get`, `script_write`, `script_attach`, `script_check`, `run_headless`, `project_package`. Real-Godot CI job. | 5–7 days | CI job runs real Godot 4.7.2: builds a sample project through the tools, script_check catches a seeded parse error, run_headless catches a seeded runtime error (G6), the package zip opens with `--import` |
| **E2 — Tests + repair loop + agent** | `test_run` + `sina_test_runner.gd`, `scene_instance`, new job type `game_engine_build`, GameAgent prompt + tool-calling over the provider pool, repair loop with budgets, Jobs page iteration view | 5–7 days | From one prompt, a 3D "collect the cores" game reaches all-green assertions in ≤3 repair rounds on ≥3 of 5 fixed prompts (eval harness in CI with recorded LLM fixtures) |
| **E3 — See + ship** | `screenshot` (Xvfb + Mesa llvmpipe, gl_compatibility), `export_web` (pinned export templates + sha), sandboxed preview origin, `sina-godot-worker` image + Render service | 4–6 days | Screenshot PNG non-black; web export loads in Playwright with no console errors |
| **E4 — Web runtimes behind the same tools** | `WebR3FAdapter` (scene manifest ops) and `WebPhaserAdapter` (definition ops) implement the shared subset; Playwright smoke for `run_headless`/`test_run`/`screenshot` | 5–7 days | Same E2 eval prompts pass on R3F |
| **E5 — MCP exposure + "connect your own editor" (Plus)** | Expose engine tools on `/api/v1/mcp` with write scopes, approvals and audit. SINA-authored Godot editor plugin (GDScript) talking to SINA over a user-paired token. Unity/Unreal bridges later, written by SINA, run on the user's licensed editor. | 2–3 weeks, plus legal review | Pairing works end-to-end on the owner's machine. Legal sign-off on Unity/Unreal terms. |

## 12. Milestone E1 — files to create next

```
backend/src/engine/
  types.ts                         # zod schemas for every E1 tool (§6), Diagnostic, ResPath, Allowed* catalogs
  catalog/nodeTypes.ts             # AllowedNodeType + per-type AllowedProperty map (typed)
  ToolRegistry.ts                  # register/describe/call; ownership, quotas, audit, batch flush points
  adapters/EngineAdapter.ts        # interface §4.1
  adapters/godot/GodotAdapter.ts   # maps tools → op batches / runner commands
  adapters/godot/GodotRunner.ts    # spawn with prlimit, env scrub, timeout+SIGKILL, output caps, optional bwrap
  adapters/godot/logParser.ts      # G5–G7 rules → Diagnostic[]
  adapters/godot/scriptPolicy.ts   # §8.1 lint (tokenizer-based, not regex-only)
  adapters/godot/opsSchema.ts      # JSON op format written to ops.json
  workspace/ProjectWorkspace.ts    # res:// ↔ fs mapping, normalization, protected paths, quotas, zip packaging
backend/tests/
  engine-schemas.test.ts           # schema accept/reject cases
  engine-script-policy.test.ts     # deny-list cases (OS.execute, HTTPRequest, dynamic load, addons path…)
  engine-log-parser.test.ts        # fixtures captured from real Godot 4.7.2 output (parse error, runtime error, shutdown noise)
  engine-workspace.test.ts         # path traversal, protected paths, quotas
  engine-godot.integration.test.ts # runs only when GODOT_BIN is set; full E1 exit-gate scenario
tools/godot-engine-runner/
  README.md                        # contract, pinned version, limits
  sina/sina_ops.gd                 # SINA-authored op interpreter (create scene, add/set/remove node, attach script)
  sina/sina_tree_dump.gd           # writes scene tree JSON
  templates/empty_3d/ templates/empty_2d/   # project.godot + main scene (room_3d = existing godot4-room-worker template)
  scripts/fetch-godot.sh           # download pinned 4.7.2 zip, verify sha256 + SHA512-SUMS.txt, unzip to $GODOT_HOME
  Dockerfile                       # debian:bookworm-slim, non-root, bubblewrap, pinned Godot (E3 adds xvfb + mesa)
.github/workflows/ci.yml           # new job "Godot engine runner (real headless)": fetch-godot.sh → GODOT_BIN=… npm test -- engine
```

Env vars (no secrets in the repo):
`GODOT_BIN`, `ENGINE_WORK_ROOT` (default `/tmp/sina-engine`), `ENGINE_RUN_TIMEOUT_MS` (20000), `ENGINE_MAX_CONCURRENCY` (2), `ENGINE_SANDBOX` (`bwrap`|`prlimit`), and later `ENGINE_WORKER_URL` + `ENGINE_WORKER_TOKEN` for remote worker mode (same pattern as `UE5_WORKER_URL`).

Op format (`ops.json`, SINA-defined):

```json
{ "version": 1,
  "ops": [
    { "op": "scene_create", "path": "res://scenes/level.tscn", "rootType": "Node3D", "rootName": "Level" },
    { "op": "node_add", "scene": "res://scenes/level.tscn", "parent": ".", "type": "CSGBox3D", "name": "Floor",
      "props": { "size": [20,1,20], "use_collision": true } },
    { "op": "script_attach", "scene": "res://scenes/level.tscn", "node": "Floor", "script": "res://scripts/floor.gd" }
  ] }
```

`result.json`: `{ "version": 1, "results": [ { "i": 0, "ok": true, "nodePath": "." }, … ], "saved": ["res://scenes/level.tscn"] }`.

## 13. What can be verified now vs later

| Check | When | Status |
|---|---|---|
| Godot 4.7.2 headless runs, imports the repo template, builds and saves a scene, attaches a script, parse-checks, runs scenes; RSS ~94 MB | Done in this session (arm64 sandbox) | [VERIFIED] |
| Runtime script errors don't change the exit code | Done | [VERIFIED] |
| Screenshot impossible with the `headless` driver | Done | [VERIFIED] |
| Same behaviour on x86_64 `ubuntu-latest` CI | E1 CI job | [ASSUMED] |
| Screenshots via Xvfb + Mesa | E3 CI job | [ASSUMED] |
| Web export with pinned templates | E3 | [ASSUMED] |
| bwrap / user namespaces on Render | E1 staging probe | [ASSUMED] — unknown |
| Concurrency on 512 MB Render free | E3 load test | [ASSUMED] |
| Unity/Unreal terms for hosted use | Legal review before E5 | [ASSUMED] not allowed |

## 14. Decisions needed from the owner

1. **Approve running model-authored GDScript** inside the sandboxed Godot runner (§8). Without this, E1 is limited to template scripts plus data ops.
2. **Worker hosting:** a second Render free service for `sina-godot-worker` (recommended), or the owner's own machine/VPS if egress isolation is required before Render can be verified.
3. Confirm the engine builder stays **Plus-only** at launch.

## 15. E1 implementation notes (2026-12-09)

Delivered in `backend/src/engine/`, `backend/src/game/godot/`, `backend/src/api/routes/game.ts` and
`tools/godot-engine-runner/` (README there has the full contract). Differences from the plan above:

- **Web export pulled into E1** (was E3). New finding: the official editor exporter
  (`--export-release`) peaks at **~650–700 MB RSS** [VERIFIED], which cannot run on 512 MB. E1 therefore
  defaults to `ENGINE_EXPORT_MODE=pack`: SINA's `sina_pack.gd` packs `project.godot`, text scenes and
  GDScript with the runtime `PCKPacker` (~90 MB RSS) and the page uses the shared `web_nothreads_release`
  engine files. G11 is now [VERIFIED] for both modes; the pack is also booted headless
  (`--main-pack index.pck`) as an export check, and the page was booted in Chromium (SwiftShader WebGL2)
  under the sandbox CSP [VERIFIED].
- Extra tools: `engine.script_from_template` (vetted scripts, tracked by SHA-256), `engine.ops_flush`,
  `run_headless.selfTest` (vetted game manager proves the game is winnable headless).
- `engine.script_write` (model-authored GDScript) ships behind `GODOT_ALLOW_MODEL_SCRIPTS=false`
  (owner decision §14.1 still open). When enabled it needs the policy lint **and** bwrap; without bwrap
  it fails closed. Docker's default seccomp blocks bwrap's user namespaces, so containers (Render) run
  vetted templates under `prlimit` only.
- Hosting (§14.2): the production image became Debian slim (glibc) with the Piper TTS change, so G10 is
  moot: the full image (`deploy/full/Dockerfile`, formerly the root `Dockerfile`) now ships the pinned Godot (`INSTALL_GODOT=true` by default; `false` keeps
  the scene-viewer fallback). CI builds a game inside the image at `--memory=512m` (G12).
- CI job **"Godot engine (real headless E2E)"** installs the pinned binary (SHA-512 pinned and checked
  against `SHA512-SUMS.txt`) and runs the E1 exit gate plus prompt → project → export → `index.html`.

## 16. Phase 1 genre notes (2026-12-09)

- `GamePlan.genre`: `arena3d` (default, E1 behaviour kept), `platformer2d`, `topdown_shooter2d`, `runner2d`.
  User-facing description: [`GAME_CREATION.md`](./GAME_CREATION.md).
- New vetted scripts (all pass the model-script policy lint): `hud`, `touch_button`, `backdrop_2d`, `block_2d`,
  `pickup_2d`, `hazard_2d`, `goal_2d`, `player_side_2d`, `side_game_2d`, `player_top_2d`, `shooter_game_2d`.
  `game_manager` gained a `lose_text` export; its E1 version is kept byte-identical in
  `tools/godot-engine-runner/vetted-legacy/` so older stored games still restore as trusted.
- New tool `engine.asset_from_library { projectId, asset: 'font_vazirmatn' }`: copies SHA-256-pinned,
  licence-checked binaries; agents still cannot write binary files. The pack exporter packs a `.ttf` only when
  it is byte-identical to a library asset. `engine.export_web.page` gained an optional `controlsHint`.
- Allowlist: only `Camera2D` view properties were added (smoothing, limits). No node types were added; 2D
  visuals are drawn by vetted scripts, enemies and bullets are data inside the vetted shooter manager.
- 2D layouts are generated and validated in TypeScript (`backend/src/game/godot/levels2d.ts`) before any
  engine launch; the headless self-test is an autopilot through the real engine physics (platformer/runner) or
  a stationary turret with the real weapon (shooter), so `SINA_AUTOTEST_PASS` proves the generated level can be
  won.


## 17. E2 notes (2026-12-10)

Shipped in this slice (one mergeable PR):

- **`runner3d` genre** (3D lane runner). Vetted scripts `runner_player_3d` (kinematic, deterministic lane hero:
  keys + swipe, jump/slide, autopilot for `--sina-autotest`), `runner_obstacle` (`block` / `low` / `high`, hit test
  by position so browser and headless agree), `runner_pickup`, `runner_manager` (HUD, win/lose, prints
  `SINA_AUTOTEST_PASS genre=runner3d …` / `SINA_AUTOTEST_FAIL genre=runner3d crash kind=… distance=…`).
  Track generator + validator in `backend/src/game/godot/runner3d.ts`: every row leaves at least one fully free
  lane, rows are at least `minRowGap` apart (a two-lane move at top speed + reaction), coins never sit on an
  obstacle, and the finish fits the 3300-frame self-test budget. Physics come from presets per difficulty only.
  Scene uses existing allowlisted nodes (CSGBox3D, MeshInstance3D, Camera3D…); no node type was added.
- **`engine.test_run`** tool: one headless run + assertions `{expectMarkers, forbidMarkers, maxErrors,
  maxWarnings, maxPeakRssMb, mustExitCleanly}`. Defaults forbid `SINA_AUTOTEST_FAIL` and any error diagnostic,
  so a Godot runtime error that still exits 0 fails the test. Every genre's self-test now goes through it.
- **Repair loop over the data plan** (`backend/src/game/godot/repair.ts`, used by `GodotGameBuilder.build`):
  a failed gate (`LAYOUT_INVALID`, `SELF_TEST_FAILED`, `RUNTIME_ERRORS`, `SCENE_EDITS_FAILED`, …) becomes a
  normalised signature (numbers and temp paths stripped) and a deterministic plan change (easier difficulty →
  shorter level → fewer obstacles / no timer) plus a new layout seed. At most 3 repairs; stops early when a
  signature repeats or the job deadline is near. Repairs are recorded in `output.metadata.repairs` and warnings.
  No code is repaired: `GODOT_ALLOW_MODEL_SCRIPTS` stays `false`.
- Measured locally (Godot 4.7.2 headless, arm64, 2 vCPU): runner3d build ≈ 3 s end to end (self-test ≈ 0.45 s,
  pack export ≈ 0.8 s), Godot peak RSS ≈ 95–98 MB; 14/14 hard-difficulty seeds and 5 EN/FA prompts passed with
  zero repairs. CI builds and boots one runner3d game (Chromium + SwiftShader).

Next (not in this slice):

1. **Agent tool-calling loop**: let the planner model call `engine.*` tools itself (JSON tool calls through the
   existing `IProvider.generateText`, ≤60 calls, same ToolRegistry audit), with this repair loop as the outer
   gate; diagnostics + failing `test_run` checks are the feedback. Model GDScript still off.
2. Model-proposed acceptance assertions (plan-level `expectMarkers`), validated by the schema above.
3. Runner3d polish: Kenney CC0 character/props via `asset_from_library` (needs the editor exporter or a
   pre-imported pack), curves/slopes, power-ups; mobile on-screen hint overlay.

## 18. Genre framework (2026-12-11)

- Genres are declared once in `backend/src/game/godot/genres/registry.ts` (id, EN/FA names, vetted
  templates, EN/FA planner keywords, orientation, controls, samples, self-test pass marker) and built by a
  `GenreBuilder` (`genres/types.ts`: `prepare` seeded layout → `scene` via `SceneApi` (engine tools only) →
  `summary` → `selfTest` budget). Detection, the model's genre menu, controls hints, the public
  `GET /api/v1/game/genres` listing, the Studio picker, the unit self-test, the real-Godot integration test
  and the CI build + Chromium boot all iterate the registry. Explicit `input.genre` overrides detection and
  the model. Portrait genres set a 720×1280 viewport. Details and "adding a genre": `docs/GAME_GENRES.md`.

## 19. Agent tool-calling loop (2026-12-14)

The planner model can now drive the build itself through SINA's agent tools, in a bounded loop, before the
deterministic pipeline. Code: `backend/src/game/godot/agent/` (`tools.ts`, `loop.ts`, `model.ts`, `assertions.ts`).

- **Tools** (wire names use `_` because OpenAI-compatible routes reject dots; the audit log shows `engine.*`):
  `engine_plan_inspect`, `engine_plan_set` (every field validated one at a time by the zod plan schema; genre
  locked when the user chose one; prompt negations such as "no traps" / "no timer" / "without enemies" enforced),
  `engine_entity_add` / `engine_entity_remove` (only entities the vetted templates build: pickups, obstacles,
  platforms, track segments, waves, move/gate pairs, laps, quiz questions — mapped to bounded plan fields),
  `engine_assert_propose`, `engine_test_run` (a full attempt: seeded layout → project → vetted scripts → scene →
  `engine.script_check` → `engine.test_run`, plus the model's assertions), `engine_diagnostics`,
  `engine_screenshot_meta` (viewport, node counts by type, scripts; pixels are honestly reported as
  `skipped: headless_renderer`), `engine_finish`. The model never writes code; `GODOT_ALLOW_MODEL_SCRIPTS` stays false.
- **Model-proposed assertions** (≤8, data only): `pass_metric` (a number the genre's vetted manager prints on
  `SINA_AUTOTEST_PASS`, e.g. `collected`, `waves`, `correct`, `place`), `layout` (a layout-summary number) and
  `max_peak_rss_mb`. They can only make a build stricter: SINA's own gates (pass marker, no runtime errors, soak)
  always apply. Results are stored in `selfTest.modelAssertions`.
- **Budgets**: 8 model turns, 40 tool calls (hard cap 60), 3 test runs, 150 s (and never closer than 180 s to the
  job deadline), 40k tokens (provider usage, else chars/4), 6 calls per turn. A plan changed after its last test
  gets one final SINA test. Only a plan whose last test passed ships; that attempt is reused (no second build).
- **Fallbacks**: native function calling (`IProvider.chatWithTools`; the pool walks
  `AGENT_TOOL_PROVIDER_ORDER`, default qwen-cloud → gemini → groq → openrouter `:free` → huggingface, never MiniMax)
  → JSON-action protocol over `generateText` when no route has tools (`TOOLS_UNSUPPORTED` / `NO_TOOL_PROVIDERS`,
  or `GODOT_AGENT_JSON_ONLY=true`) → the deterministic pipeline (model JSON plan or keyword plan + data-plan repair
  loop) when the model is down on its first turn, makes no progress, or never passes. Cerebras has no permanent
  free tier (trial credit, card required), so no adapter.
- **Flag** `GODOT_AGENT_LOOP` (`true`/`false`); **default on since 2026-12-14** after the real-Godot CI job passed with the scripted mock model (native + JSON) across 6 genres and every fallback path. Set `GODOT_AGENT_LOOP=false` to turn it off. Job metadata gets `agent`
  (used, fallbackReason, mode, provider, stopReason, steps, toolCalls, testRuns, tokens, durationMs, assertions,
  per-call log without prompts or model text).
- **CI**: `tests/game-agent-loop.test.ts` (no Godot) and `tests/game-agent-godot.integration.test.ts` (real Godot
  4.7.2) with a scripted mock model (`tests/helpers/scriptedAgentProvider.ts`, no network): native and JSON modes
  across platformer2d, runner3d, topdown_shooter2d, quiz, match3 and arena3d, plus an impossible assertion
  (falls back, still ships), a provider that is down, and a prose-only model.

## 20. Pro 3D look + CC0 asset library (2026-12-19)

Goal: generated 3D games (arena3d, runner3d) look like a finished product, not primitives, while keeping the
security model (vetted scripts only, `GODOT_ALLOW_MODEL_SCRIPTS=false`, catalog-only assets).

- **Asset library** `tools/godot-engine-runner/assets/library3d/` (56 assets, ~3.9 MB, README lists every asset):
  Kenney Platformer Kit / Nature Kit models (animated characters with idle/walk/sprint/jump/fall/crouch/die,
  pickups, obstacles, props), Poly Haven sky panoramas, ambientCG PBR maps (albedo, normal GL, roughness),
  Kenney sound effects. **CC0-1.0 only**; licence pages read 2026-12-19, licence texts in `LICENSES/`, source
  archive and file SHA-256s in `manifest.json` (mirrored in `backend/src/engine/catalog/library3d.generated.ts`).
  Rebuilt by `scripts/library3d/build_library3d.py`. Committed (small) rather than fetched at build time, so CI and
  the Docker image need no network for assets.
- **Tool** `engine.asset3d_place { projectId, asset: <catalog id>, slot }`: the asset's kind must fit the slot
  (sky, ground, wall, hero, pickup, obstacle_a..c, prop_a..d, block, sfx_*); files land at fixed names under
  `res://assets3d/` (protected from ordinary writes) and are recorded in `res://assets3d/sina_assets3d.json`,
  so `restoreExport` places them again (job storage stays text-only). The low-memory packer packs `.glb/.jpg/.ogg`
  under `res://assets3d/` only when their SHA-256 is in the catalog.
- **Plan** `look` (optional): `{style: pro|classic, sky, ground, wall, hero, pickup, obstacles[≤3], props[≤4]}` —
  zod enums of catalog ids per kind; URLs/paths are impossible. Missing picks come from the prompt's theme and the
  seed (`look3d.ts`). `style: classic` keeps the old primitive scene.
- **Vetted templates** (lint-clean, literal `res://assets3d/` paths only):
  `pro_world_3d` (WorldEnvironment: panorama sky + sky ambient/reflections, ACES tonemap, glow, SSAO, depth fog,
  colour adjustment, sun shadows (2 splits), triplanar PBR ground/wall materials; adaptive tier: phones and any
  device under 24 fps after 3 s drop SSAO/MSAA and shorten shadows; prints `SINA_PRO3D_FPS` in the browser),
  `pro_model_3d` (runtime `GLTFDocument` load of a slot, cached as PackedScene per run, fitted into a box; hero
  animations chosen from the parent's motion: idle/walk/run/jump/fall, crouch on slide, die on crash),
  `pro_fx_3d` (joins `sina_media`: CPUParticles3D bursts on pickup/jump/hit/win, camera shake via h/v offset,
  Kenney sfx; the procedural media layer keeps the music).
- **Renderer**: web export uses the Compatibility (WebGL 2) renderer. Per Godot's renderer comparison
  (docs.godotengine.org/en/stable/tutorials/rendering/renderers.html) it supports tonemapping, glow, SSAO, depth/height
  fog, adjustments, reflection probes, MSAA 3D; it does **not** support SDFGI, VoxelGI, SSR, SSIL, volumetric fog or
  DOF, and LightmapGI baking needs a RenderingDevice GPU — so none of those are used. Project settings added to the
  allowlist: `rendering/anti_aliasing/quality/msaa_3d`, `rendering/lights_and_shadows/directional_shadow/{size,soft_shadow_filter_quality}`.
- **Node allowlist unchanged**: particles, animation players and environments are created at runtime by the vetted
  scripts; game logic (hit tests, pickups, autopilot, soak) is unchanged, so self-test and soak markers still hold.
- **Tests**: `tests/game-3d-pro.test.ts` (catalog ↔ manifest ↔ files, CC0 licence texts, allowed sources, size
  budget, self-contained glb + character animations, slot contract, plan look validation, lint, protected folder) and
  `tests/game-3d-pro-godot.integration.test.ts` (real Godot: EN+FA arena3d/runner3d through self-test, pack, soak;
  restore; plan picks; classic). CI's Chromium boot fails a pro game whose sky or hero did not load.
- **Editor exporter** (`ENGINE_EXPORT_MODE=editor`, not the default): `assets3d/*` is in the preset's include filter so
  the raw files ship next to the imported ones [NOT VERIFIED in this slice].

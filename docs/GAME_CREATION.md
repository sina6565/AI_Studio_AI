# Game creation

SINA AI STUDIO has two game pipelines:

1. **One prompt → playable Godot 4 web game** (`game_build` with `{ "prompt": … }`). This is the main path.
   It builds a real, playable game from SINA-vetted Godot scripts, proves in a headless self-test that the
   game can be won, and serves it as a sandboxed web build plus a downloadable Godot project.
2. **Scene manifest + image viewer** (`game_creation`, and `game_build` with a scene spec). Generates
   scene artwork and a standalone HTML scene viewer. It is a visual preview, not a playable game, and is
   also the fallback when Godot is not installed on the server.

Native UE5 room authoring is separate: see [3D_GAME_ROOM_PIPELINE.md](./3D_GAME_ROOM_PIPELINE.md).

## 1. One prompt → playable game

```http
POST /api/v1/jobs
{ "type": "game_build", "input": { "prompt": "یک بازی پلتفرمر در جنگل با ۱۰ دانه", "engine": "auto", "language": "auto" } }
```

`language` is `en`, `fa` or `auto` (Persian script in the prompt → `fa`). When the job completes:

- `GET /api/v1/game/:jobId/preview-url` → sandboxed preview page (`index.html` + `index.pck`).
- `GET /api/v1/game/:jobId/project.zip` → the Godot 4.7 project (opens in the standard editor).
- The job's `output.metadata` holds `genre`, `plan`, `layout` (seed and layout summary), `selfTest`
  markers, timings and sizes.

### Genres

All genres are declared in one registry (`backend/src/game/godot/genres/registry.ts`); see
[`GAME_GENRES.md`](GAME_GENRES.md) for the framework, the live list, explicit genre choice
(`input.genre`, Studio *Game type* picker, `GET /api/v1/game/genres`) and how to add a genre.

| `genre` | Game | Win / lose | Controls (keyboard · mobile) |
|---|---|---|---|
| `arena3d` (default) | 3D third-person arena: collect every item, optional timer | all items / timer ends | arrows or WASD, Space jumps · drag to move |
| `platformer2d` | 2D side-scroller: platforms generated from a seed, collectibles, spike hazards, goal flag | reach the flag / lose all lives or timer | ← → or A D, Space / ↑ / W jumps · on-screen ◀ ▶ and jump buttons |
| `topdown_shooter2d` | 2D top-down arena: waves of enemies that path around obstacles, score, health | clear every wave / health reaches 0 | arrows or WASD, Space / J / mouse shoots (auto-aim at the nearest visible enemy, mouse aims when moved) · on-screen direction pad + fire |
| `runner2d` | 2D auto-runner: jump over obstacles and pits, distance score, finish line | reach the finish distance / lose all lives | Space / ↑ / W jumps · on-screen jump button |
| `runner3d` | 3D lane runner (Subway Surfers / Temple Run / Pepsiman feel): auto-run on 3 lanes, walls (change lane), low bars (jump), high bars (slide), coins, finish gate | reach the finish gate / hit an obstacle (Enter or tap retries) | ← → or A D change lane, ↑ / W / Space jump, ↓ / S slide · swipe left/right/up/down, tap = jump |

Touch buttons appear on mobile browsers (and after the first touch anywhere). They are multi-touch, so
"run right" and "jump" can be held together. After a win or loss, Enter or a tap restarts.

### Genre detection

The keyword planner scores English and Persian keywords; strong ones name the genre, weak ones hint.

| Genre | Strong keywords | Weak keywords |
|---|---|---|
| `platformer2d` | platformer, platforms, side-scroll, jump and run · پلتفرمر، پلتفرم، سکو | jump, leap, hop, flag · پرش، بپر، پریدن، پرچم |
| `topdown_shooter2d` | shooter, top-down, twin-stick, bullet hell · تیراندازی، تیرانداز، شوتر | shoot, gun, blast, zombie, enemy, wave, alien · شلیک، تفنگ، دشمن، زامبی |
| `runner2d` | runner, endless, auto-run, running game · دونده، دویدن، بی‌پایان | run, escape, chase · فرار، تعقیب |
| `runner3d` | lane runner, lanes, subway surfers, temple run, pepsiman, 3D runner · لاین، سه‌مسیر، ساب‌وی، پپسی‌من — or any runner keyword **plus** "3D / سه بعدی" | — |
| `arena3d` | "3D", arena, سه بعدی (3D without a runner cue) | everything else falls back here |

Persian keywords are matched only at the start of a word (JavaScript `\b` does not work for Arabic
script), so `بدون` ("without") does not count as `بدو` ("run!"). "Hard/سخت/چالش" and
"easy/kids/آسان/کودک" set the difficulty. A model plan (when a free text provider is configured) may pick
the genre itself; it is validated by the same schema.

### The plan (data only)

`backend/src/game/godot/gamePlan.ts` — a strict zod schema. The model never writes code and never
chooses physics numbers:

- `genre`, `title` (≤60), `tagline` (≤160, page only), `itemLabel` (≤20), `winText` / `loseText` (≤40),
  `colors` (7 × `#RRGGBB`), counts and sizes for the 3D arena, `difficulty` (easy/normal/hard),
  `levelLength` (platforms, or runner distance × 10 m), `waves` (shooter), `lives`.
- **In-game text may be English or Persian.** Allowed: Latin letters, the Arabic-script block used by
  Persian, ASCII and Persian digits, spaces, ZWNJ (U+200C) and `' ! ? . , : ( ) -` plus Persian `، ؛ ؟`
  and `« »`. Refused: control characters, BiDi overrides/isolates and marks (U+202A–202E, U+2066–2069,
  LRM/RLM/ALM), BOM, Arabic number signs, emoji, other scripts, quotes, `%`, `<`/`>`.
- 2D physics (run speed, jump impulse, gravity) and enemy numbers come from fixed SINA presets per
  difficulty (`levels2d.ts`: `SIDE_PHYSICS`, `SHOOTER_TUNING`).

Plans stored by older builds (no `genre`) parse as `arena3d`.

### Seeded layouts, validated before Godot starts

`backend/src/game/godot/levels2d.ts` generates every 2D layout from the seed `jobId:title`:

- **Platformer / runner.** Platforms (pillars) are added one at a time. A candidate platform is kept only
  if a frame-by-frame simulation of the character — the same fixed physics and the same autopilot rule as
  the vetted GDScript (hold right; jump when the edge of the supporting platform is within
  `edgeLookahead` px and another platform lies ahead, or a hazard starts within `hazardLookahead` px) —
  lands on it with at least 10 px of foot overlap, never touches a side or passes within 4 px of a corner,
  and keeps a 3 px margin from every hazard. Each check is repeated with the jump triggered 4 px earlier
  and 4 px later, so a level never depends on frame-perfect timing. Collectibles are then placed only on
  stretches the reference run walks, and the whole level is simulated once more (all items, goal). A level
  that would need more than the self-test frame budget is shortened automatically; a level that cannot be
  made valid fails the job with `LAYOUT_INVALID`.
- **Shooter.** Obstacles are placed away from the player and the six spawn points; the arena is checked on
  the same 20 px navigation grid the game uses (cells blocked by obstacles grown by the enemy radius):
  every spawn must be reachable from the player by breadth-first search, ≥90 % of free cells connected, and
  the wave plan must fit the frame budget (waves are reduced if needed).

### Headless self-test (proof the game is winnable)

`engine.run_headless` with `-- --sina-autotest` (60 fps fixed, ≤3600 frames):

| Genre | What the self-test does | Pass marker |
|---|---|---|
| `arena3d` | moves the player onto every pickup | `SINA_AUTOTEST_PASS collected=N total=N` |
| `platformer2d`, `runner2d` | an autopilot drives the real character through the real Godot physics; any hazard, fall or missed item fails | `SINA_AUTOTEST_PASS genre=… collected=N total=N frames=F` |
| `topdown_shooter2d` | the player stands still and fires the real weapon at the nearest enemy in line of sight until every wave is cleared | `SINA_AUTOTEST_PASS genre=topdown_shooter2d waves=W kills=K health=H frames=F` |

Anything else prints `SINA_AUTOTEST_FAIL <reason>` and the job fails honestly with that reason
(`SELF_TEST_FAILED`). The Godot run of a side-view level matches the TypeScript simulation to within one
frame in our measurements.

### Persian / RTL text in the game

- The **Vazirmatn Bold** font (v33.003, SIL OFL-1.1, from the official
  [GitHub release](https://github.com/rastikerdar/vazirmatn/releases/tag/v33.003)) ships in
  `tools/godot-engine-runner/assets/fonts/` with its licence, pinned by SHA-256. Every game gets
  `res://fonts/Vazirmatn-Bold.ttf`, `res://fonts/Vazirmatn-OFL.txt` and `res://sina_assets.json`
  through `engine.asset_from_library`.
- The vetted HUD (`hud.gd`) loads the font at runtime and applies it to every label and button, so
  Godot's advanced text server (HarfBuzz shaping + ICU BiDi; present in the standard and web builds)
  joins Persian letters and orders mixed text correctly. Persian games set right-to-left text direction,
  mirror the HUD corners and show Persian digits (۰–۹) in the 2D HUDs.
- The web page uses `lang="fa" dir="rtl"` and a Persian controls hint.

### Build stages and limits

plan → layout → `project_create` → vetted scripts + font → scene nodes → `script_check` →
`run_headless` (self-test) → `export_web` (low-memory pack + headless boot of the pack) →
`project_package`. Measured on the pinned Godot 4.7.2 (arm64 sandbox, 2026-12-09): 2.4–3.6 s per game,
Godot peak RSS ~96–99 MB per step, ~150–170 KB own files per game (the font is ~120 KB of that) plus the
shared 40 MB engine files. Fits the 512 MB Render free tier with `ENGINE_MAX_CONCURRENCY=1`.

Not yet: sprites/textures, music and sound effects, prompt-based iteration of an existing game, more
genres, Android export. See the runner README for the engine-side details.

## 2. Scene manifest + image viewer (legacy)

```json
{
  "type": "game_creation",
  "projectId": "507f1f77bcf86cd799439011",
  "input": {
    "title": "Original Project",
    "description": "A short description of the original game concept.",
    "genre": "adventure",
    "artStyle": "stylised",
    "scenes": [{ "name": "Opening Scene", "description": "Describe the original setting." }]
  }
}
```

The optional `projectId` is checked against the authenticated user's project. A `game_build` job with a
scene spec reuses a stored manifest and produces only the neutral HTML scene viewer (no gameplay).

## Product boundary

SINA AI STUDIO contains only original game concepts, mechanics, names, art direction and code. The Godot
runner, its op interpreter and every vetted gameplay script were written for SINA; other MCP/engine
projects were studied for ideas only. Third-party assets are added only under MIT, OFL, Apache-2.0 or CC0
with their licence file shipped next to them and recorded in `backend/src/engine/catalog/assets.ts`.

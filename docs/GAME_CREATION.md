# Game creation

SINA AI STUDIO has two game pipelines:

1. **One prompt → playable Godot 4 web game** (`game_build` with `{ "prompt": … }`). This is the main path.
   It builds a real, playable game from SINA-vetted Godot scripts, proves in a headless self-test that the
   game can be won, soak-tests the exported build with random play, and serves it as a sandboxed web build
   plus a downloadable Godot project. Every game gets a **build score**, and can be changed with a short
   **edit prompt** (`game_edit`, English or Persian) that rebuilds it as a new version through the same gates.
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

### Sound, music and sprites (media layer)

Every game gets SINA-generated sound effects on its events, a looping background track per mood, and
pixel-art sprites in `platformer2d`, `runner2d` and `topdown_shooter2d`: all original SINA code, CPU
only, deterministic from a seed. The optional `input.media` section (`enabled`, `seed`, `mood`, `sfx`,
`music`, `sprites`, `musicVolume`, `sfxVolume`) controls it, and `output.metadata.media` reports what
was made. In the game, M mutes and - / = change the music volume. Details:
[`GAME_MEDIA.md`](GAME_MEDIA.md).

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

**Negation (Phase 2).** `promptIntent.ts` reads each clause for negated concepts before any keyword
matching: a negator (`without`, `no`, `not`, `don't want`, `remove` · `بدون`, `بی‌`, `هیچ`, `حذف`) followed
within three words by a concept, or a Persian verb-final negation after it (`دشمن نباشد`, `دشمن‌ها را حذف
کن`). Concepts: enemies, shooting, timer, hazards, jumping, hard, easy; "enemies or traps" carries the
negation over the joiner. Negated phrases are blanked out of the keyword text and rule genres out:
"without enemies"/"بدون دشمن" can never select `topdown_shooter2d` or `tower_defense2d` (the Phase 1 bug: the weak keyword
"enemies" used to win), "no jumping" rules out the platformer, "no timer" forces `timeLimitSeconds = 0`,
"without spikes/traps" sets `hazards: false`, and "not too hard" is not hard. A model plan that picks a
ruled-out genre is replaced by the keyword plan (with a warning); an explicit genre from the API / Studio
picker always wins. This lives in `genreSignal()` in `genres/registry.ts` (`detectGenre()` uses it).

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
- Phase 2 edit fields (all default, so older plans still parse): `speedStep`, `jumpStep`, `enemyStep`
  (integers −2…3) scale the presets in small vetted steps (+8 % run/move and enemy speed, +5 % jump
  impulse, ±1 enemy per wave), and `hazards` (side-view genres) turns spikes/blocks off. The 2D layout
  is always generated and validated with the scaled numbers, so an edit can never make a level
  impossible; step 0 reproduces the Phase 1 level exactly.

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

### Soak test (quality gate, Phase 2)

After the self-test, the **exported pack** (`index.pck`, exactly what the browser loads) is played
headless by the vetted probe `soak_probe.gd`, which the scene contains as the `Soak` node
(inert in normal play; it only wakes with `-- --sina-soak`). **Coverage:** the soak gate runs for the
genres whose registry `templates` list `soak_probe` — `arena3d`, `platformer2d`, `runner2d` and
`topdown_shooter2d`, `flyer2d`, `racing2d`, `match3`, `quiz`, `tower_defense2d`, `runner3d`, `slide_puzzle` and `maze` (the probe taps the screen at seeded rhythms, taps the
race start line, steers at random, swaps match-3 gems through real board taps, taps quiz answers (some questions left to time out), builds and upgrades towers through real board taps, taps sliding-puzzle tiles (some off the gap's row and column), walks the maze by tapping beside the player (mostly along the shortest route, sometimes into walls) and switches lanes, jumps and slides at random in the lane runner and restarts after each crash through the real end-screen path). A genre without a probe still passes the self-test and export gates, but its soak is reported as
`soak.skipped = "no soak probe for <genre> yet"` (not a failure; see "Not yet" below). `engine.run_headless` takes
`soak: { seed, frames, exportedPack, screenshots }` (exclusive with `selfTest`).

- **Bounded and accelerated:** `GAME_SOAK_SECONDS` (default 30, 5–45) of game time at a fixed 60 fps
  (1800 frames), which the headless engine runs in ~0.4–1.1 s wall time, Godot peak RSS ~96–98 MB. The
  run is killed at 60 s wall time; the verdict also fails above 512 MB peak RSS.
- **Inputs:** seeded per job (`soakSeed(jobId)`, so a rebuild replays the same session): a scripted
  opening (run right and jump / move and fire / walk forward) then random segments of 0.2–1 s per genre
  (keyboard actions, jumps re-pressed, fire), ~18 % of segments are touches on the on-screen buttons, and
  after a win or loss the probe restarts the game through the real restart path (Enter / `ui_accept`).
- **Checks every physics frame:** players (and shooter enemies) have finite positions and velocities and
  stay inside the level bounds the builder passes to the probe; no softlock (no movement over
  `still_epsilon` and no change of collected/kills/score/wave/lives/health for 8 s while the game is
  running); the end screen must reload within 5 s of the restart input (2D genres); no physics frame may
  take over 250 ms (stall).
- **Verdict (`soak.ts`):** clean only when the probe prints `SINA_SOAK_PASS`, the engine exits 0 within
  its timeout, the log has no error and no warning from the game's own `res://` scripts. Anything else
  fails the job with `SOAK_FAILED` and the reason (e.g. `out_of_bounds node=Player pos=(31,1419,0)`,
  `softlock no_progress_for=8s …`, `engine error: res://scripts/x.gd:4: …`). The job's metadata keeps
  `soak` (seed, frames, restarts, wins, losses, touches, max frame ms, RSS, warnings).
- **Screenshots:** the server engine runs headless (dummy renderer, no framebuffer), so the probe skips
  them and reports `screenshots: { status: "skipped", reason: "headless_renderer" }`; the gate uses the
  logs. With a real renderer (`--sina-soak-shots`) it saves 3 PNGs (25 %, 50 %, 90 %). In CI the web
  build is additionally played for ~12 s in Chromium (SwiftShader WebGL2) with seeded random keys and
  3 screenshots are taken (`godot-web-smoke.mjs --soak`: each must be a real frame and the frames must
  change; any `SCRIPT ERROR` fails).

The first soak runs found two real bugs, both fixed: a player could run off the left end of a side-view
level (an invisible `LeftWall` now closes it), and a fall into a pit during the post-respawn blink was
ignored, so the character fell forever (`side_game_2d.gd` now always respawns on a fall; the Phase 1
copy is kept in `vetted-legacy/` so older games still restore).

### Build score (Phase 2)

Every game job stores `buildScore = { builds, soakClean, promptMatch, score }` in `output.metadata`
(and in `error.details` when a gate fails). `promptMatch` is deterministic (`buildScore.ts`): it re-reads
the prompt with the planner's negation-aware rules and checks the plan and layout — genre (when the
prompt names one), "not <genre>" for negations, theme (item label or palette), the requested count
(placed collectibles), difficulty, "no timer", "no hazards" and the in-game language. Checks the prompt
does not ask for are not counted. For edits it checks that each applied edit is visible against the
parent plan. `score` = 40 (builds) + 30 (clean soak) + 30 × share of prompt checks passed. For a genre
without a soak probe, `buildScore.soakSkipped = true` and the score is builds + prompt match scaled to 100. The studio
shows it as chips on the Jobs page.

### Prompt-based iteration (`game_edit`, Phase 2)

```http
POST /api/v1/jobs
{ "type": "game_edit", "input": { "parentJobId": "<completed game_build or game_edit job>", "prompt": "سریع‌تر" } }
GET  /api/v1/game/:jobId/versions
```

The parent must be the user's own completed Godot game. The server sets `input.rootJobId` from the
parent's history (clients cannot). The deterministic parser (`editPlan.ts`) turns the prompt into edit
operations, applied to the parent's plan within the schema bounds, then the game is rebuilt through
every gate (layout validation, self-test, export, soak) as a new version. The level seed and language
are the parent's, so a colour change does not reshuffle the level.

| Edit (EN · FA) | Effect |
|---|---|
| faster / slower · سریع‌تر، تندتر / آهسته‌تر، کندتر | 3D: player speed ±1.5; 2D: `speedStep` ±1 |
| jump higher / lower · پرش بلندتر / پرش کوتاه‌تر | 3D: jump velocity ±1; side-view: `jumpStep` ±1 (shooter: not applicable) |
| more / fewer enemies · دشمن بیشتر / دشمن کمتر | shooter: `enemyStep` and waves ±1; side-view (no enemy units): more hazards = hazards on / difficulty ±1 |
| without enemies · بدون دشمن، بی‌دشمن | side-view: no hazards; shooter: refused (a shooter needs enemies) |
| harder / easier · سخت‌تر / آسان‌تر | difficulty ±1 (lives, 3D obstacles and timer follow) |
| N items · ۲۰ تا ستاره | collectible count (3–30); a known item word also sets the item label |
| colour · رنگ آبی، بازیکن قرمز، آسمان بنفش | palette (world), or player / sky / floor / items |
| night / day · شب / روز | darker / brighter palette, fog at night |
| longer / shorter · طولانی‌تر / کوتاه‌تر | level length ±4, waves ±1, or 3D arena ±8 |
| more lives · جان بیشتر; timer / no timer · بدون زمان | lives ±2; timer on/off |
| make it a runner · پلتفرمر / شوتر … | genre switch (strong genre word only) |
| make it space / desert · فضا، کویر … | theme (palette, item label, shape) |

Edits that do not fit the genre are listed under `version.edits.ignored` with the reason. When the
parser finds nothing it can apply and a free text model is configured, the model may return a
**data-only JSON patch** of plan keys, validated by zod against the same plan schema (no code, no
unknown keys, BiDi/control characters refused). If still nothing applies, the job fails with
`EDIT_NOT_APPLIED` and the reason. Each version stores `version = { number, rootJobId, parentJobId,
editPrompt, edits: { source, applied, ignored } }`; `GET /game/:jobId/versions` lists the original and
every edit (including failed ones, with their error and score). The Jobs page has an edit box (English
or Persian, `dir="auto"`) and the version list for each Godot game.

### Build stages and limits

plan → layout → `project_create` → vetted scripts + font → `media_generate` (sound, music, sprites) → scene nodes → `script_check` →
`run_headless` (self-test) → `export_web` (low-memory pack + headless boot of the pack) →
`run_headless` soak on the exported pack → `project_package`. Soak adds ~0.4–1.1 s per game (measured
2026-12-09, arm64 sandbox, 30 s of game time). Measured on the pinned Godot 4.7.2 (arm64 sandbox, 2026-12-09): 2.4–3.6 s per game,
Godot peak RSS ~96–99 MB per step, ~150–170 KB own files per game (the font is ~120 KB of that) plus the
shared 40 MB engine files; with the media layer (2026-12-13) a game's pack is ~600–670 KB. Fits the 512 MB Render free tier with `ENGINE_MAX_CONCURRENCY=1`.

Not yet: prompt edits tuned for those genres (the edit parser was written for the original
four; ops that do not fit are listed as ignored), sprites for the newer 2D genres and art for the 3D genres (see
[`GAME_MEDIA.md`](GAME_MEDIA.md) for the media layer's limits), Android export, soak screenshots on the
server itself (headless; CI takes them in Chromium), and free-form edits beyond the listed operations
without a configured text model. See the runner README for the engine-side details.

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

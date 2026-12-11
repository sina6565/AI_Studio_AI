# Game genres — the genre framework

SINA's one-prompt game builder (Godot 4.7.2 headless, see `GAME_ENGINE_MCP_DESIGN.md` and
`GAME_CREATION.md`) builds many kinds of games from **one registry**. A genre is a data
entry plus vetted GDScript templates plus a TypeScript scene builder. The model never writes
code: it only fills the zod data plan (`backend/src/game/godot/gamePlan.ts`). Model-written
GDScript stays off (`GODOT_ALLOW_MODEL_SCRIPTS=false`).

## Genres live today

| id | Name (EN / FA) | View | Screen | Win / lose | Since |
|---|---|---|---|---|---|
| `arena3d` | 3D collect-them-all / جمع‌آوری سه‌بعدی | 3D | landscape | collect all items (optional timer) | E1 (#125) |
| `platformer2d` | 2D platformer / پلتفرمر دوبعدی | 2D side | landscape | reach the flag / lose all lives | Phase 1 (#128) |
| `topdown_shooter2d` | Top-down shooter / تیراندازی از بالا | 2D top-down | landscape | clear every wave / health 0 | Phase 1 (#128) |
| `runner2d` | 2D endless runner / دونده‌ی دوبعدی | 2D side | landscape | reach the finish / lose all lives | Phase 1 (#128) |
| `runner3d` | 3D lane runner / دونده‌ی سه‌بعدی | 3D | landscape | reach the finish gate / crash | E2 (#131) |

Every genre has: keyboard **and** touch controls, a score, a game-over / win screen with
restart (Enter or tap), English and Persian in-game text (Vazirmatn OFL font, RTL HUD for
Persian, Persian digits), and a headless **self-test**: with `-- --sina-autotest` an
autopilot plays the real game and prints `SINA_AUTOTEST_PASS genre=<id> …` only when it
proved the generated level winnable (`SINA_AUTOTEST_FAIL …` otherwise). A build that does not
pass is repaired over the data plan (≤3 repairs, `repair.ts`) or fails honestly.

## How a genre is chosen

1. **Explicit** — `POST /api/v1/jobs` with `{"type":"game_build","input":{"prompt":"…","genre":"<id>"}}`
   (or the *Game type* picker in Studio → *One prompt → Godot game*). `"auto"` (default)
   means detect. An explicit genre also overrides the genre the model puts in its plan, and
   the model is told which genre the user chose.
2. **Auto-detect** (`genres/registry.ts → detectGenre`), English and Persian:
   - lane-runner cues (`lane runner`, `subway surf…`, `temple run`, `سه‌مسیر`, …) → `runner3d`;
   - a "3D" cue (`3D`, `سه بعدی`) → `runner3d` with a runner cue, a genre flagged
     `beats3dCue` when its strong keyword is present, otherwise `arena3d`;
   - otherwise each genre's keywords score the prompt (strong +3, weak +1); the highest score
     wins, registry order breaks ties; no cue → `arena3d`.
   - Persian keywords use `fa()` so they never match inside a longer unrelated word
     (`بدون` does not mean `بدو`).
3. **Model plan** — when a free text provider is up, the model gets a genre menu built from
   the registry (`planSystemPrompt()`), returns JSON, and zod validates it; invalid → the
   keyword planner. Builds never depend on an LLM.

`GET /api/v1/game/genres` (public) lists the registry: id, EN + FA name and summary,
2D/3D, orientation, controls. Studio reads it for the picker, so a new genre shows up in
the UI without a frontend change.

## Adding a genre

1. **Registry entry** — `backend/src/game/godot/genres/registry.ts`: add the id to
   `GAME_GENRES` and a `GenreDefinition` (names, summary, 2D/3D, `orientation`,
   project template, `templates`, `keywords` EN + FA, title rules, lose text, controls,
   `allowsTimer`, `planNotes`, EN + FA `samples`, `passMarker`). TypeScript refuses to
   compile until every field exists.
2. **Vetted templates** — `tools/godot-engine-runner/vetted/<name>.gd`, added to
   `VETTED_SCRIPT_IDS` in `backend/src/engine/types.ts`. A genre manager owns the rules,
   score, game over + restart, touch + keyboard input and the `--sina-autotest` autopilot
   that prints the pass marker. Only allowlisted APIs (the script-policy lint runs in the
   tests). Draw with `_draw()` and keep data in arrays: no runtime scene loading, no
   network, no files.
3. **Scene builder** — `backend/src/game/godot/genres/<id>.ts` exporting a `GenreBuilder`
   (`genres/types.ts`): `prepare` (seeded, validated layout in TypeScript — throw to fail
   with `LAYOUT_INVALID`), `scene` (nodes through `SceneApi`, which only calls SINA engine
   tools), `summary`, `selfTest` (frame budget, ≤3600 frames at 60 fps). Register it in
   `genres/builders.ts` — the `Record` type makes a missing builder a compile error.
4. **Portrait** — `orientation: 'portrait'` makes the build set a 720×1280 viewport with
   `canvas_items` + `expand` stretch, so the game fills a phone held upright and still
   works on desktop. Lay out from `get_viewport_rect()` so wider screens stay centred.
5. **Tests and CI come for free** — `tests/game-genre-registry.test.ts` checks every
   entry (names, templates exist + lint, self-test marker in the templates, both samples
   detect as the genre, a builder exists, explicit genre works). The real-Godot
   integration test and the CI job *Godot engine (real headless E2E)* build **both
   samples of every registered genre**, require the pass marker, and boot every build in
   headless Chromium at phone size (412×915, touch) — screenshots are uploaded in the
   `godot-one-prompt-sample` artifact (`genre-shots/`). The production image build runs the
   same list at `--memory=512m`.

## Limits

- Levels/boards are generated from a seed and validated in TypeScript before Godot starts;
  genres whose difficulty cannot be proven (e.g. a puzzle with no moves) must reshuffle or
  fail, never ship an unwinnable game.
- Self-test budget: ≤3600 physics frames (60 s of game time) per build; long levels are
  shortened with a warning.
- Godot runs headless at ~95 MB RSS per build (512 MB Render budget); builds are serial.

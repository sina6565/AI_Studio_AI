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
| `match3` | Match-3 puzzle / پازل جورچین سه‌تایی | 2D board | **portrait** | reach the target score / out of moves | genres PR 2 |
| `flyer2d` | Endless flyer / پرواز بی‌پایان | 2D side | **portrait** | pass every gate / lose all lives | genres PR 2 |
| `quiz` | Quiz / trivia / کوئیز و مسابقه‌ی اطلاعات | 2D cards | **portrait** | answer every question / lose all lives | genres PR 3 |
| `racing2d` | Top-down racing / مسابقه‌ی ماشین از بالا | 2D top-down | **portrait** | finish on the podium (top 3) | genres PR 3 |
| `tower_defense2d` | Tower defense / دفاع از برج | 2D board | **portrait** | survive every wave / base lives 0 | genres PR 3 |
| `slide_puzzle` | Sliding puzzle / پازل لغزنده | 2D board | **portrait** | put the numbered tiles in order / out of moves | genres PR 4 |
| `maze` | Maze / هزارتو | 2D grid | **portrait** | reach the exit within the step limit / out of steps | genres PR 5 |
| `memory_pairs` | Memory pairs / جفت‌یابی حافظه | 2D grid | **portrait** | find every pair within the turn limit / out of turns | memory PR |
| `edu_learn` | Learning game (from a lesson) / بازی آموزشی (از روی درس) | 2D cards | **portrait** | answer every card (quiz battle: and beat the rival) / lose all lives | 2026-12-25 |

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
   network, no files. Add `'sina_media'` to the genre's `templates` and play sounds with
   `get_tree().call_group("sina_media", "play", "<jump|hit|pickup|shoot|explosion|click|win|lose>")`
   on its events (see [`GAME_MEDIA.md`](GAME_MEDIA.md)); add the genre's default mood to
   `GENRE_MOODS` in `backend/src/game/media/index.ts` (and sprites to `GENRE_SPRITES` when it draws any).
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

## Genre notes

- **memory_pairs** — face-down cards (3×4 easy, 4×4 normal, 4×6 hard) dealt two per symbol by a seeded shuffle; two flips make a
  turn, a mismatch flips back after 0.5 s. Turn limit = 2× pairs + 4 + slack from levelLength. Touch: tap a card; keyboard:
  arrows + Enter. Self-test: an autopilot with perfect memory of seen cards clears the board within the limit.
- **maze** — perfect maze (one route between any two cells) carved by a seeded depth-first walk, so it is always
  solvable. Size 6x8 / 8x10 / 10x13 by difficulty (+2 columns, +3 rows by levelLength), step limit = 3 x cells,
  3-12 optional gems for score. Touch: tap the side of the hero you want to go; keyboard: arrows. Self-test: the
  autopilot walks the breadth-first shortest route through the real rules.

- **slide_puzzle** — 3×3 board (4×4 on hard) of numbered tiles with one gap; tile colours run along the solution
  so progress reads without the numbers. The board is scrambled from the solved state by legal moves only
  (seeded, never undoing the previous move), so it is always solvable. Scramble = `levelLength × 1.5 + 8`
  (16–60 moves), move limit = 3 × scramble + 30. Touch: tap a tile in the gap's row or column and the run
  slides; keyboard: an arrow slides the tile on the far side of the gap. Self-test: the autopilot undoes the
  scramble through the real rules and must finish inside the limit.

- **match3** — 7×8 board, 5 gem kinds (6 on hard); every kind has its own colour *and* shape. The board is
  seeded in the template (no starting matches, at least one valid swap, reshuffled when stuck). Moves =
  `levelLength × 2` (12–40), target = moves × 22 / 30 / 38 points (easy / normal / hard); cascades multiply
  points. Touch: drag a gem onto a neighbour or tap two neighbours; keyboard: arrows + Space grabs, arrow
  swaps. Self-test: a greedy autopilot (biggest immediate clear) must reach the target within the moves.
- **flyer2d** — tap / click / Space / ↑ / W flaps. Fixed 720×1280 playfield centred on any screen. Gate gaps
  are a seeded bounded random walk; TypeScript checks every gap fits the flyer and every climb between two
  gaps is ≤ 80 % of what the preset physics can climb in the time between gates. Gates = `levelLength × 2`
  (10–36, capped to the 60 s self-test budget); lives from the plan (a hit gives a short shield). Self-test:
  the autopilot must pass every gate with **zero** hits (10/10 hard seeds pass locally).
- **quiz** — four answers per question, a per-question timer (20 / 15 / 10 s for easy / normal / hard),
  lives from the plan (1–5). The model may write 5–12 questions on the user's topic (`questions` in the plan,
  zod-validated safe text, one right + 1–3 wrong answers, fillers added); otherwise SINA's own EN / FA
  general-knowledge banks are used. Answer order is shuffled from the seed. Touch / click, keys 1–4, or
  ↑ ↓ + Enter. Self-test: the autopilot answers every question through the real button code path.
- **racing2d** — closed track from a seeded smooth curve; TypeScript rejects any bend tighter than 1.2 × the
  car's turning circle at top speed. Three rivals, each slower than the player's top speed; laps =
  `levelLength / 4` (2–4, capped to the self-test budget). Auto-throttle; steer ← → / A D, brake ↓ / S,
  on-screen ◀ ▶ + brake on mobile. Self-test: the autopilot must finish in the top 3.
- **tower_defense2d** — 8×12 board, a seeded path from the top row to the bottom row (validated: no gaps,
  no revisits, ≥ 8 build slots beside it). Waves = `waves + 2` (3–8, capped to the budget); difficulty sets
  lives, starting gold and enemy strength. Tap a free square to build, tap a tower to upgrade; arrows + Space
  on keyboard. Self-test: the autopilot must survive every wave.

### edu_learn (learning game from a lesson, 2026-12-25)

Paste a lesson or name a topic ("Make a learning game from this lesson: …", "از روی این درس یک
بازی آموزشی بساز: …"). Three modes, picked from the prompt (`eduMode` in the plan):

- `quiz_battle` (default): four-answer cards against a seeded rival ("Robo" / «ربات»); finish
  every card with a score at least the rival's. Rival accuracy 45 / 60 / 75 % by difficulty.
- `flashcard_race` ("flashcards", "term", "definition", «فلش‌کارت»): definition → term cards on
  a short timer (10 / 8 / 6 s) with a +25 streak bonus.
- `word_game` ("word game", "vocabulary", "fill in the blank", «واژه», «جای خالی»): a lesson
  sentence with one word replaced by "( ... )".

Cards come from the free text route (the model writes `questions` only from the lesson). With
no model, `genres/eduLesson.ts` makes them offline from the lesson: "term: definition",
"term - definition", "X is Y" / "X یعنی Y" lines become flashcards, other sentences become
fill-the-gap cards, and wrong answers are other terms from the same lesson. Only a lesson with
nothing usable falls back to SINA's general bank (the job warns). The game reuses the vetted
`quiz_game` template (new optional settings: `mode_title`, `rival_*`, `streak_bonus`,
`genre_tag`), so the self-test, soak driver and safe-text rules are the quiz's. Inspired by the
idea of lesson-to-game apps (StudyQuest, Ludiz, MowiMi, Kablam named by the owner); nothing is
copied and no external service is called.

## Limits

- Levels/boards are generated from a seed and validated in TypeScript before Godot starts;
  genres whose difficulty cannot be proven (e.g. a puzzle with no moves) must reshuffle or
  fail, never ship an unwinnable game.
- Self-test budget: ≤3600 physics frames (60 s of game time) per build; long levels are
  shortened with a warning.
- Godot runs headless at ~95 MB RSS per build (512 MB Render budget); builds are serial.

# SINA Game Library

A read-only catalog of **5,751 commercially usable game-building assets** (≈416 MB) that the game
builder can drop into a generated game: rigged and animated characters, props, room/environment kits,
vehicles, PBR textures, HDRIs, 2D sprites and UI, sound effects, music loops and fonts (including
the Persian/Arabic Vazirmatn family).

* **Binaries** live in the public Hugging Face dataset
  [`90nili/sina-game-library`](https://huggingface.co/datasets/90nili/sina-game-library)
  (free hosting, public, CORS-enabled `resolve/main/...` URLs).
* **This repo** only keeps the manifest (`backend/src/gameLibrary/manifest.json`, compact form,
  one item per line) plus the code that searches it and loads files at runtime. No asset binaries
  are committed.

| Category | Items | Size |
|---|---:|---:|
| character (rigged, animated) | 49 | 10 MB |
| prop | 419 | 52 MB |
| environment (room / city / dungeon kits, nature) | 1,838 | 51 MB |
| vehicle | 210 | 8 MB |
| texture (PBR sets) | 54 | 165 MB |
| hdri | 24 | 76 MB |
| sprite | 1,157 | 7 MB |
| ui | 1,341 | 2 MB |
| sfx | 537 | 10 MB |
| music | 105 | 34 MB |
| font | 17 | 0.6 MB |

Sources: Kenney (kenney.nl), Poly Haven, ambientCG, OpenGameArt (CC0 entries only), the three.js
RobotExpressive sample (Tomás Laulhé, CC0) and Vazirmatn (Saber Rastikerdar, OFL-1.1).

## Licence policy

**Only CC0-1.0 assets are accepted. Fonts may additionally be SIL OFL-1.1.** Nothing else
(no CC-BY, no CC-BY-SA, no "free for non-commercial", no unknown licences).

* Every pack and every expanded item records `licence`, `licenceUrl`, `source` and `author`.
  `backend/tests/game-library.test.ts` fails if any item has a licence outside
  `ALLOWED_LICENCES` (`CC0-1.0`) or, for fonts, `FONT_EXTRA_LICENCES` (`OFL-1.1`), or lacks an
  https source.
* CC0 needs no attribution. Crediting is still kind: `creditLine(item)` in
  `frontend/src/games/gameLibrary.ts` produces a credits-screen line.
* OFL fonts can be embedded in commercial games and exported builds. The font file must not be
  sold on its own; the licence text ships at `fonts/vazirmatn/OFL.txt` in the dataset.
* OpenGameArt pages that only *request* a link (but are licensed CC0) are fine to use; entries with
  any other licence are dropped by the pipeline.

## How the game builder uses it

### Backend catalog

`backend/src/gameLibrary/catalog.ts` expands the compact manifest into `GameLibraryItem`s with
absolute URLs and licence fields, and offers:

* `searchGameLibrary({ q, tag, category, kind, pack, actions, maxBytes, limit, offset })`
* `getGameLibraryItem(id)`, `gameLibraryFacets()`
* `fighterRoster(actions)`: rigged characters that have every requested action
  (default `idle, walk, punch, kick, hit`), skinned rigs first.
* `describeForPrompt(items)`: one short line per item, small enough for an LLM planning prompt.

Characters carry `animations` (canonical action → clip name in the GLB, only for clips that really
exist), `clips` (every clip) and `rig` (`skinned` or `node-hierarchy`). Canonical actions:
`idle, walk, run, jump, punch, kick, hit, death, attack, shoot, crouch`. Every rig has a short
generated `hit`/`Hit` recoil clip.

### HTTP API (public, read-only)

Mounted at `/api/v1/game-library` (`backend/src/api/routes/gameLibrary.ts`), cached 5 minutes:

| Route | What |
|---|---|
| `GET /` | search: `?q=&tag=&category=&kind=&pack=&actions=&maxBytes=&limit=&offset=` |
| `GET /facets` | counts and bytes per category, top tags, licence policy, size budget |
| `GET /packs` | every source pack with licence, source URL and author |
| `GET /fighters` | rigged characters, `?actions=punch,kick,hit` |
| `GET /items/:id` | one item |

Environment:

* `GAME_LIBRARY_ENABLED` (default `true`; `false` makes every route answer 404).
* `GAME_LIBRARY_BASE_URL` (optional): serve files from a mirror/CDN instead of Hugging Face.

### three.js loader (browser)

`frontend/src/games/gameLibrary.ts`:

```ts
import { createGameLibraryLoaders, fetchGameLibrary } from './games/gameLibrary';

const lib = createGameLibraryLoaders(renderer);
const [fighter] = (await fetchGameLibrary({ category: 'character', actions: 'punch,kick,hit' })).items;
const model = await lib.loadModel(fighter);       // GLTFLoader + MeshoptDecoder (+ DRACOLoader)
scene.add(model.scene);
model.play('punch', { once: true, then: 'idle' }); // canonical action -> real clip
// frame loop: model.update(dt)

const sky = await lib.loadHdri(hdriItem, { resolution: '1k' });  scene.environment = sky.environment;
const floor = await lib.loadMaterial(textureItem, { repeat: 4 }); // albedo/normal/roughness/ao/metalness
await lib.loadFont(vazirmatnItem, 'Vazirmatn');
```

* `loadModel` prefers the `files.meshopt` sibling (EXT_meshopt_compression) on the web when there is
  one (only produced when it saves ≥ 25 %), and falls back to the plain GLB.
* `resolveActionClip` maps an action to a clip with fallbacks (`run` → `sprint`, `punch` →
  `attack-melee-right`, …).

### Godot

Generated Godot games download the **plain main file** (`item.url`), never the meshopt sibling.
Godot 4.7.2 rejects GLBs that use `KHR_draco_mesh_compression` or `EXT_meshopt_compression`
at import/runtime, so every main `*.glb` in the dataset is a plain, uncompressed, engine-agnostic
GLB (also fine for Blender and Unity). `tools/game-library/godot_check_glb.gd` loads files the same
way a generated game does (`GLTFDocument.append_from_file` + `generate_scene`) and lists the
animations:

```bash
godot --headless --path <any-empty-project> \
  --script tools/game-library/godot_check_glb.gd -- path/to/*.glb
```

**Last check (2026-12-25, Godot 4.7.2.stable.official, headless):** all **49 character GLBs**
loaded with their animation players (Kenney Animated Characters: 11 clips each; Blocky
Characters: 28; Mini Characters: 33; RobotExpressive: 15), and all **2,467 other model GLBs**
loaded too: 2,516 / 2,516, `GLB_CHECK fails=0`. Staged file sizes matched the manifest for every
model, and spot checks of the HF copies matched as well.

## Size budget

`budget` in the manifest, enforced by the tests: a model ≤ 5 MB, any file ≤ 8 MB, the whole
library ≤ 1 GB.

## Rebuilding the library

The pipeline is in `tools/game-library/`. It is not part of the app build or CI. It needs Python 3,
Node 20+, `ffmpeg`, and `pip install huggingface_hub`. All paths come from the environment, and
the Hugging Face token comes **only** from `HF_TOKEN` (never written to a file or the repo).

| Variable | Default | Meaning |
|---|---|---|
| `GAMELIB_WORK` | current dir | work dir; `plan/` and the selection JSONs are written here |
| `GAMELIB_SRC` | `./src` | downloaded sources (`kenney/`, `ph/`, `acg/`, `fonts/vazirmatn/`, `three/`) |
| `GAMELIB_X` | `./x` | extracted Kenney zips (`x/<slug>/...`) |
| `GAMELIB_STAGE` | `./stage` | output tree uploaded to Hugging Face |
| `GAMELIB_PH_META` | `$GAMELIB_SRC/ph` | cached Poly Haven asset lists (`ph_h/t/m.json`) |
| `HF_REPO` | `90nili/sina-game-library` | target dataset |
| `HF_TOKEN` | (none) | write token, only for `hf_upload.py` |

```bash
mkdir -p /data/gamelib && cd /data/gamelib
cp -r <repo>/tools/game-library/* . && npm install

# 1. sources (all CC0 / OFL)
for s in <kenney slugs>; do ./kenney_download.sh "$s"; done   # src/kenney/<slug>.zip, checks the CC0 badge
for z in src/kenney/*.zip; do unzip -oq "$z" -d "x/$(basename "$z" .zip)"; done
python3 fetch_ph.py        # Poly Haven HDRIs, textures, models -> src/ph, ph_selection.json
python3 fetch_acg.py       # ambientCG 1K materials -> src/acg, acg_selection.json
python3 fetch_oga.py saved-search.html oga_pages.json   # OpenGameArt CC0 pages (also oga_music.json)
# plus: src/three/RobotExpressive.glb (three.js examples, CC0), src/fonts/vazirmatn/ (OFL release zip)

# 2. plan + process (process shards can run in parallel)
python3 plan.py                                   # plan/jobs.json, items.json, packs.json
node process.mjs glb,combine,copy,preview,fetch,audio 0 1
python3 manifest.py                               # plan/manifest.json + manifest.compact.json
python3 hf_card.py                                # stage/README.md + manifest.full.json, drops orphans

# 3. check, publish, update the repo
godot --headless --path <empty-project> --script godot_check_glb.gd -- $(find stage/models -name '*.glb' ! -name '*.meshopt.glb')
HF_TOKEN=... python3 hf_upload.py                 # or --models-only
python3 write_repo_manifest.py <repo>/backend/src/gameLibrary/manifest.json
cd <repo>/backend && npx jest tests/game-library.test.ts   # GAME_LIBRARY_LIVE=1 also probes HF URLs
```

What `process.mjs` does per job kind:

* `glb`: dedup/prune/weld/resample, textures resized (`maxTex`) and re-encoded, written as a
  plain GLB; a `.meshopt.glb` sibling is kept when it is ≥ 25 % smaller; for animated rigs a short
  `hit` recoil clip is generated from the rig's own idle pose.
* `combine`: Kenney Animated Characters: one GLB per skin with the rig, the skin texture and every
  animation clip merged.
* `copy`, `preview` (WebP thumbnails), `fetch` (Poly Haven thumbnails), `audio` (OGG Vorbis; other
  formats or files > 5 MB are transcoded with ffmpeg).

`inspect.mjs <file.glb ...>` prints clips, skins, triangle and texture counts for a quick look.

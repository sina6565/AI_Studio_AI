# SINA AI STUDIO — One-prompt 3D asset pipeline (`generateAsset(prompt) → GLB`)

Status: **operational** with the built-in free provider. The GPU path is wired and tested but **off** until the owner points it at a self-hosted worker.

All code in `backend/src/asset3d/` is original SINA AI STUDIO code, written from the Khronos glTF 2.0 specification. Other projects were studied for ideas only (what a worker contract looks like, which models are licensed for commercial use); nothing was copied.

## What you get

```
prompt ──► planner (EN + فارسی keywords, deterministic)
        ├─► [auto, GPU worker configured + healthy]  text → image (Image Pool) → image → 3D (GPU worker) → validate → re-root
        └─► [default / fallback]                      parametric recipe → GLB writer → validate
                                                                         └─► model.glb (+ model_lod1.glb)
```

- **Output**: glTF 2.0 binary (`model/gltf-binary`), one mesh, one primitive per PBR metallic-roughness material, `POSITION` (with exact min/max), `NORMAL` (unit), `TEXCOORD_0`, 16/32-bit indices, Y-up, **metres**, origin at the **bottom centre**, plus a lower-detail **LOD1** file.
- **Kinds (built-in)**: crystal, tree (pine / oak), rock, chest, coin, tower, robot, planet, crate, barrel, sword, house, mushroom, and a seeded "artifact" for anything else. Colours (red/قرمز, gold/طلایی, purple/بنفش …), sizes (tiny/ریز … giant/غول), low-poly, glow/درخشان and sci-fi words are read from the prompt.
- **Deterministic**: the same prompt (and seed) gives byte-identical GLBs, so a wiped disk is repaired by rebuilding from the stored plan.
- **Cost**: zero. CPU only, no keys, no network, no dependencies beyond what the backend already ships.

### Verified

- Every kind passes SINA's own validator **and** the Khronos glTF-Validator (npm `gltf-validator`, Apache-2.0, dev-only) with **0 errors and 0 warnings** (`backend/tests/asset3d-glb.test.ts`).
- All 34 sample GLBs (17 prompts × full + LOD1) import into **Godot 4.7.2** headless with PBR `StandardMaterial3D` surfaces, correct heights and `minY = 0`.
- Rendered with three.js in headless Chromium (SwiftShader) to check they look right.

## API

| Route | Auth | What it does |
|---|---|---|
| `POST /api/v1/assets3d` | JWT | Queue an `asset_3d_generation` job → `202 { jobId }` |
| `POST /api/v1/generate/asset3d` | JWT | Same, through the generic generate route |
| `POST /api/v1/jobs` with `type: "asset_3d_generation"` | JWT | Same, through the jobs route |
| `POST /api/v1/assets3d/instant` | JWT | Built-in provider only, returns the GLB bytes immediately |
| `GET /api/v1/assets3d/capabilities` | JWT | Which providers are on (GPU worker health and declared licenses) |
| `GET /api/v1/assets3d/:jobId/model.glb` / `model_lod1.glb` | JWT (owner) | Download |
| `GET /api/v1/assets3d/:jobId/download-url` | JWT (owner) | 1-hour tokenized URLs for viewers and game engines (no header needed) |
| `GET /api/v1/assets3d/file/:jobId/:token/model.glb` | token | Tokenized download (CORS-open) |

Job input (`strict`): `{ prompt (1–2000), mode?: "auto"|"procedural"|"gpu", seed?, heightM? (0.01–200), lod? (default true), referenceImage? (base64 / data URL, PNG/JPEG/WebP ≤ 10 MB) }`.

Job result: `result.contentUrl` = `/api/v1/assets3d/<jobId>/model.glb`, `result.metadata` = `{ engine: "asset3d", provider, mode, fallback, attempts[], plan, stats { triangles, vertices, bounds, sizeM }, lod { url, stats }, regenerable, license }`.

In code:

```ts
import { generateAsset } from './asset3d/Asset3DService';
const { glb, lodGlb, stats } = await generateAsset('یک کریستال بنفش درخشان', { lod: true });
```

## Safety: everything is validated, the GPU path is fail-closed

`validateGlb()` runs on every GLB before it is stored or served: header magic / version / length, JSON chunk, BIN chunk, buffer views and accessors in range and aligned, `POSITION` min/max equal to the real data, indices below the vertex count, unit normals, attribute counts, no external or data URIs (buffers or images), no Draco, an allowlist for `extensionsRequired`, a default scene with geometry, and size / triangle caps. It also reports scene bounds in metres through the node hierarchy.

The GPU adapter (`GpuWorkerAsset3DProvider`):

- is **disabled** unless `ASSET3D_GPU_WORKER_URL` is set (no default host; http/https only; no credentials in the URL);
- refuses to send work until `GET /v1/health` declares the model's **code, weights and every dependency license**, all on `ASSET3D_GPU_ALLOWED_LICENSES` (default MIT, Apache-2.0, BSD-2/3, 0BSD, MPL-2.0). A worker that lists `nvdiffrast` or a non-commercial weight is refused;
- streams the response with a hard size cap, a timeout, `redirect: "error"`, and a content-type check;
- validates the GLB, re-roots it to the bottom centre at the planned height, and validates again.

In `auto` mode any GPU failure falls back to the built-in provider and the reason is recorded in `attempts`. `gpu` mode fails instead. The text → image step uses the existing Image Pool (Cloudflare Workers AI → Pollinations) with a single-object, plain-background prompt and accepts only inline images.

### GPU worker contract (SINA spec)

```
GET  /v1/health      → { "status": "ok", "model": { "id": "triposr", "codeLicense": "MIT", "weightsLicense": "MIT",
                          "dependencies": [ { "name": "torchmcubes", "license": "MPL-2.0" }, { "name": "rembg", "license": "MIT" } ] } }
POST /v1/image-to-3d { "image": { "data": "<base64>", "mime": "image/png" }, "prompt": "...", "seed": 123, "targetTriangles": 100000 }
                     → 200, Content-Type: model/gltf-binary, body = GLB
Authorization: Bearer $ASSET3D_GPU_WORKER_TOKEN (optional)
```

The worker itself is not in this repository yet. A SINA-written worker around **TripoSR** (MIT code + MIT weights) is the recommended first one; it must export GLB without `nvdiffrast`.

## Hosting note (GPU)

- Nothing paid is enabled. **RunPod, Vast.ai and similar GPU hosts are paid** and are not configured anywhere; using one needs the owner's explicit approval first.
- Free options: a GPU the team already owns, run on the same private network, with `ASSET3D_GPU_WORKER_URL=http://<host>:<port>`.
- Until then the built-in provider serves every request.

## License verdicts (checked 2026-12-09 from the actual LICENSE files / model cards)

| Item | Real repo | License (opened) | Verdict for SINA (commercial product) |
|---|---|---|---|
| three.ws | [nirholas/three.ws](https://github.com/nirholas/three.ws/blob/main/LICENSE) | Apache-2.0 | ✅ Code is usable with notices. Its hosted "Forge" text→3D calls third-party models on their servers, so it is **not** integrated; studied for ideas only. |
| Tesseract (prompt→mesh FastAPI) | [AdityaSinghDevs/tesseract](https://github.com/AdityaSinghDevs/tesseract/blob/main/LICENSE) | AGPL-3.0 (custom summary pointing to AGPL) | ❌ Not integrated: network copyleft would force the whole service open. Ideas only. |
| asset-studio (local prompt→GLB) | [zorrobyte/asset-studio](https://github.com/zorrobyte/asset-studio/blob/master/LICENSE) | 0BSD (code) | ⚠️ Code is free to use, but its default pipeline runs Pixal3D/TRELLIS.2 (nvdiffrast, see below) and `briaai/RMBG-2.0` (non-commercial), and needs an RTX 5090. Not integrated. |
| TRELLIS.2 (Microsoft) | [microsoft/TRELLIS.2](https://github.com/microsoft/TRELLIS.2/blob/main/LICENSE), [HF microsoft/TRELLIS.2-4B](https://huggingface.co/microsoft/TRELLIS.2-4B) | MIT code + MIT weights | ⚠️ **Blocked as shipped**: GLB export `o_voxel.postprocess.to_glb` imports `nvdiffrast.torch` and rasterizes with `dr.RasterizeCudaContext()` for texture baking (`o-voxel/o_voxel/postprocess.py`), and the README marks nvdiffrast/nvdiffrec as separately licensed. Usable only after that bake step is replaced by an original, permissively licensed rasterizer, and CuMesh/FlexGEMM licenses are checked. |
| nvdiffrast (NVIDIA) | [NVlabs/nvdiffrast](https://github.com/NVlabs/nvdiffrast/blob/main/LICENSE.txt) | NVIDIA Source Code License (1-Way Commercial): "may be used … non-commercially" | ❌ Non-commercial. Any worker depending on it is refused by the allowlist. |
| Hunyuan3D 2.1 | [Tencent-Hunyuan/Hunyuan3D-2.1](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1/blob/main/LICENSE) | Tencent Hunyuan 3D 2.1 Community License | ❌ Rejected: "does not apply in the European Union, United Kingdom and South Korea", outputs may not be used outside the Territory, >1M MAU needs a separate license. |
| Roblox Cube 3D | [Roblox/cube](https://github.com/Roblox/cube/blob/main/LICENSE) | CUBE3D Research-Only RAIL-MS ("Permitted Purpose means for academic or research purposes only") | ❌ Rejected: research only (HF card says "openrail" but the repo license is research-only). |
| TripoSR | [VAST-AI-Research/TripoSR](https://github.com/VAST-AI-Research/TripoSR/blob/main/LICENSE), [HF stabilityai/TripoSR](https://huggingface.co/stabilityai/TripoSR) | MIT code + MIT weights; deps: torchmcubes MPL-2.0, rembg MIT, no nvdiffrast in `requirements.txt` | ✅ **Recommended first GPU worker** (image→3D, runs on small GPUs). |
| Stable Fast 3D (SF3D) | [Stability-AI/stable-fast-3d](https://github.com/Stability-AI/stable-fast-3d/blob/main/LICENSE.md) | Stability AI Community License | ⚠️ Free only while annual revenue < US$1M and after registering with Stability; not enabled. |
| SPAR3D | [Stability-AI/stable-point-aware-3d](https://github.com/Stability-AI/stable-point-aware-3d/blob/main/LICENSE.md) | Stability AI Community License | ⚠️ Same as SF3D. |
| Step1X-3D | [stepfun-ai/Step1X-3D](https://github.com/stepfun-ai/Step1X-3D/blob/main/LICENSE), [HF](https://huggingface.co/stepfun-ai/Step1X-3D) | Apache-2.0 code + weights | ⚠️ Geometry stage is a candidate; the texture stage (`step1x3d_texture/…`) and `requirements.txt` pull in nvdiffrast, so texturing is blocked unless replaced. Needs a large GPU. |
| Khronos glTF-Validator | [KhronosGroup/glTF-Validator](https://github.com/KhronosGroup/glTF-Validator/blob/main/LICENSE), npm `gltf-validator` 2.0.0-dev.3.10 | Apache-2.0 | ✅ Used as a **devDependency** in tests only. |

Rule of thumb carried into code: a worker is accepted only when the model's code, weights and every dependency are on the allowlist; "open weights" alone is not enough.

## Files

- `backend/src/asset3d/planner.ts` — prompt → plan (EN + Persian)
- `backend/src/asset3d/recipes.ts` — plan → parts + PBR materials
- `backend/src/asset3d/geometry/` — mesh math, primitives, seeded noise
- `backend/src/asset3d/glb/GlbWriter.ts`, `GlbValidator.ts`, `GlbTransform.ts`
- `backend/src/asset3d/providers/` — `Asset3DProvider` interface, procedural provider, GPU worker adapter
- `backend/src/asset3d/Asset3DService.ts` — routing, text → image → 3D chaining, `generateAsset()`
- `backend/src/asset3d/storage.ts`, `jobRunner.ts`, `backend/src/api/routes/assets3d.ts`

## Limits

- Built-in assets are stylised low/mid-poly compositions from 14 recipes; they are game-ready blockouts and props, not sculpted hero assets. Prompts outside the vocabulary become the seeded artifact.
- No textures in built-in output (material colours only); UVs are included so textures can be added later.
- LOD1 is a separate GLB, not an in-file LOD extension, because Godot does not read `MSFT_lod`.
- GPU-worker GLBs are stored on disk only; if the disk is wiped they return `410` (procedural ones are rebuilt).
- No rigging or animation yet.

# Free GPU music & 3D on Hugging Face ZeroGPU Spaces

> **Owner decision 2026-12-21:** a free HF account hosts only **2** ZeroGPU Spaces. The slots are
> **`sina-music`** (ACE-Step 1.5, AI music with lyrics) and **`sina-3d`**. **`sina-image` is retired**:
> images come from Cloudflare Workers AI (FLUX) + Pollinations. Its code stays in `hf-spaces/sina-image/`
> and the backend adapter stays, but the Image Pool skips `hf_space_image` unless it is named in
> `IMAGE_PROVIDER_FALLBACK_ORDER`. Note: `sina-3d`'s `/text_to_3d` tab chains through `sina-image`, so it is
> unavailable while that Space is off (`/image_to_3d`, the one the backend uses, is unaffected).

## SINA Music (`sinasaket3535/sina-music`)

| | |
|---|---|
| Model | [ACE-Music/acestep-v15-xl-turbo-diffusers](https://huggingface.co/ACE-Music/acestep-v15-xl-turbo-diffusers) via Diffusers `AceStepPipeline` (diffusers 0.43.0) |
| Licence | MIT ([model card](https://huggingface.co/ACE-Music/Ace-Step1.5), checked 2026-12-21: "You can strictly use the generated music for commercial purposes"); text encoder Qwen3-Embedding-0.6B Apache-2.0 |
| API | `/generate_music` (prompt, lyrics, duration 10–60 s, `mp3`\|`wav`, seed, vocal language `auto`/code) → (file, preview, seed, notes) |
| Source | `hf-spaces/sina-music/` (mock wiring test: `SINA_MUSIC_MOCK=1 python -m unittest hf-spaces/sina-music/test_app_mock.py`) |
| Deploy | `.github/workflows/hf-space-music.yml`: tests on PRs; on main (or manual run) publishes with secret `HF_WRITE_TOKEN` or `HF_TOKEN`, moves `sina-image` to free CPU + pauses it (frees its slot), requests ZeroGPU. No token / read-only token → a notice, no failure. |

- Persian lyrics: allowed (`fa` is one of ACE-Step's 50+ vocal languages) but quality is below English; the result carries a `qualityCaveat`.
- GPU window per call = 25 s + song length (≤ 85 s). ZeroGPU quota belongs to the caller (server IP anonymously, or the `HF_SPACE_TOKEN` account).

**Backend:** `hf_space_music` (`backend/src/providers/hfSpaces/HfSpaceMusicProvider.ts`) is the `audio_generation` route when
`MUSIC_PROVIDER=acestep` (`HF_MUSIC_SPACE` = Space id, `HF_MUSIC_TIMEOUT_MS` default 240000). Jobs go through the normal
job queue and credits (`POST /api/v1/generate/audio` with `{prompt, lyrics?, duration?, format?, language?, seed?}`).
Quota / asleep / timeout / unreachable → falls back to the SINA procedural loops (metadata `fallbackFrom`, `lyricsIgnored`);
safety refusals and invalid input do not fall back; sound-effect prompts go straight to the procedural provider. WAV is
delivered only up to 30 s (longer → MP3) to keep job documents small. Tests: `backend/tests/hf-music.test.ts`.

---

# (History) Free GPU image & 3D on Hugging Face ZeroGPU Spaces

SINA AI STUDIO can run its image and 3D features on two **free** Hugging Face
[ZeroGPU](https://huggingface.co/docs/hub/spaces-zerogpu) Spaces under the
`sinasaket3535` account. Nothing paid is used: no PRO plan, no credits, no paid
hardware.

| Space | What it does | Model (license) | Source in this repo |
|---|---|---|---|
| `sinasaket3535/sina-image` | text → image, English + Persian | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) (Apache-2.0) | `hf-spaces/sina-image/` |
| `sinasaket3535/sina-3d` | image → GLB, and text → image → GLB | [stabilityai/TripoSR](https://huggingface.co/stabilityai/TripoSR) (MIT) | `hf-spaces/sina-3d/` |

All Space code is original SINA code under the repository's proprietary LICENSE (the Spaces are public to *use*, not licensed for reuse); the owner may choose an open licence later. Helper models are also permissive:
Persian → English prompt translation with [facebook/m2m100_418M](https://huggingface.co/facebook/m2m100_418M) (MIT),
an output safety check with [Falconsai/nsfw_image_detection](https://huggingface.co/Falconsai/nsfw_image_detection) (Apache-2.0),
background removal with [rembg](https://github.com/danielgatis/rembg) (MIT) and U²-Net `u2net` weights (Apache-2.0).
**RMBG-2.0 is not used** (non-commercial licence).

## Status

- The Space apps are written and were tested locally (see *Local test results*).
- **The Spaces are not published yet.** The Hugging Face token connected for this work is
  fine-grained with read-only repo scope (`repo.content.read`), so creating a Space returns
  `403 You don't have the rights to create a space under the namespace "sinasaket3535"`.
- Until they exist, the backend adapters stay off (they are off by default anyway) and the
  public demo keeps showing "coming soon" for image and 3D; its *Try it live* button explains
  that the Space is not available.

### To publish (account owner)

1. Make sure the `sinasaket3535` account has a **verified email** (it is older than 30 days, created 2026-10-04).
   Both are required for a free account to host up to **2** ZeroGPU Spaces.
2. Create a fine-grained token with **write** access to the account's repos (Settings → Access Tokens),
   or create the two Spaces by hand (SDK: Gradio, hardware: *ZeroGPU*) and upload the folders.
3. With the token in `HF_TOKEN` (never commit it): `python hf-spaces/publish_spaces.py`.
   The script creates/updates both Spaces and requests the free ZeroGPU flavour only; if the
   account is not eligible it prints why and leaves the Space on free CPU (it will build, but
   the models need a GPU to run at a usable speed).

## Space behaviour

**sina-image** (`/generate`)
- inputs: `prompt` (≤600 chars, EN or FA), `size` (512², 768², 1024² default, 1152×864, 864×1152, 1280×720, 720×1280),
  `steps` (4–12, default **9** as on the model card = 8 DiT forwards, guidance 0), `seed` (0 = random), `translate_persian` (default true)
- outputs: image file (WebP), seed used, notes (incl. the English translation of a Persian prompt)
- safety: EN/FA prompt screen (sexual content involving minors, pornography, gore, …) before and after translation;
  outputs the classifier scores NSFW > 0.7 are blurred
- queue: 1 at a time, 16 waiting; `@spaces.GPU(duration=30)`
- limitation: Z-Image-Turbo is strongest in English and Chinese; Persian goes through a small
  translation model and can be approximate (the translation is shown so the user can rewrite it)

**sina-3d** (`/image_to_3d`, `/text_to_3d`)
- inputs: image, `remove_background` (true), `foreground_ratio` (0.5–1.0, 0.85), `mc_resolution` (128 / 192 default / 256)
- output: vertex-coloured GLB (Y-up, outward normals), the pre-processed image, info
- TripoSR code is fetched at start-up from its MIT repository at a pinned commit and used as a
  library; the CUDA `torchmcubes` extension is replaced by scikit-image marching cubes
- `/text_to_3d` calls `sina-image` with `gradio_client`, then TripoSR (spends quota on both)
- queue: 1 at a time, 12 waiting; `@spaces.GPU(duration=45)`

**ZeroGPU quota** belongs to whoever calls: about 2 GPU-minutes/day unauthenticated,
5 minutes for a free HF account. It resets 24 h after first use.

## Backend adapters (OFF by default)

| Adapter | Where | Turn on | Space id |
|---|---|---|---|
| `hf_space_image` (IProvider, `image_generation`) | `backend/src/providers/hfSpaces/HfSpaceImageProvider.ts`, registered in `providers/registry.ts` | `HF_SPACE_IMAGE_ENABLED=true` | `HF_SPACE_IMAGE_ID` |
| `hf_space_3d` (Asset3DProvider, image → GLB) | `backend/src/asset3d/providers/HfSpace3DProvider.ts`, chosen by `defaultRemote3DProvider()` in `Asset3DService.ts` | `HF_SPACE_3D_ENABLED=true` and no `ASSET3D_GPU_WORKER_URL` | `HF_SPACE_3D_ID` |

- Both use `GradioSpaceClient` (original, no dependency): the documented Gradio REST flow
  (`/gradio_api/upload`, `/gradio_api/call/<api>`, SSE result), Space id → `https://<owner>-<name>.hf.space`,
  output files fetched by path from that same host only, size caps and timeouts on every call.
- `HF_SPACE_TOKEN` is optional and server-side only. Without it the server's IP uses the anonymous
  quota, which is small and shared by every user — fine for trying it, not for production traffic.
- Errors map to stable codes: `HF_SPACE_QUOTA` (HTTP 429, retryable, so the image pool falls back),
  `HF_SPACE_UNAVAILABLE` (asleep/building), `HF_SPACE_REFUSED` (safety), `HF_SPACE_TIMEOUT`.
- `hf_space_image` is ranked after `IMAGE_PROVIDER_FALLBACK_ORDER`'s providers unless you add it there.
- The 3D GLB goes through the same `validateGlb()` + `normalizeGlbPlacement()` checks as the GPU worker.
- Tests (mocked Gradio API, no network): `backend/tests/hf-spaces.test.ts`.

## Public demo (GitHub Pages)

The *Coming soon* image and 3D cards get a **Try it live (beta)** button
(`frontend/src/demo/HfTryPanel.tsx`, `hfSpaces.ts`, `hfStrings.ts`, `hfTry.css`).

- Nothing touches the network until the visitor presses it; `@gradio/client` is code-split and
  loaded on that press. No token exists in the frontend: each visitor uses **their own** anonymous
  Hugging Face quota.
- Image: prompt (EN/FA) → image. 3D: upload a photo, or chain the image just generated → GLB in the
  demo's viewer, with a download link.
- If the Space is asleep, over quota, refuses the input or cannot be reached, the card goes back
  to "coming soon" with the honest reason (and a retry, except for quota).
- `VITE_HF_IMAGE_SPACE` / `VITE_HF_3D_SPACE` override the Space ids at build time; `off` hides the button.

## Local test results (2026-12-16, sandbox, CPU only)

| Test | Result |
|---|---|
| `sina-3d` real TripoSR on CPU, chair example, res 128 | 10,224 vertices / 20,448 faces, **43.8 s** (incl. rembg); GLB passes `validateGlb` |
| `sina-3d` via `gradio_client` against the running app, robot example, res 128 | 19,565 vertices / 39,102 faces, **66.6 s** end-to-end |
| `sina-image` via `gradio_client` (renderer mocked: the 6B model does not fit the sandbox) | API, seed, size presets, Persian translation (≈16 s first call on CPU) and prompt blocking all work |
| Backend `HfSpaceImageProvider` / `HfSpace3DProvider` against the local Gradio apps | full upload → call → SSE → file download flow works; 3D GLB re-rooted and validated |

GPU timings on ZeroGPU will be known once the Spaces are published; TripoSR's README reports
under 0.5 s per reconstruction on an A100 (mesh extraction and export add to that), and Z-Image-Turbo targets sub-second at 1024² on H800-class GPUs.

## Update 2026-12-25

- Hosting rules checked live: a free account hosts at most 2 ZeroGPU Spaces **only once it is older than
  30 days** (verified email); Gradio Spaces on free CPU need PRO (HTTP 402). `publish_spaces.py` now asks for
  ZeroGPU at creation and exits with code 5 (nothing changed) when the account is not eligible.
- Default Spaces are now `sina-video` (Wan 2.2 TI2V-5B) and `sina-music`; `sina-3d` by name.
- Music no longer needs our own Space: with a host HF token the backend uses the official public ACE-Step 1.5
  Space, then the SINA Studio Composer. Details: `docs/CREATION_QUALITY.md`.


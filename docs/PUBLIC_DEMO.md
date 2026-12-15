# SINA AI STUDIO — Public demo (GitHub Pages)

**URL (once Pages is enabled):** https://sina6565.github.io/AI_Studio_AI/

The public demo is a static, read-only preview of SINA AI STUDIO. It has no backend,
no sign-in, no credits and no saving. It is **a demonstration, not a release**.

## What is real

Every output shown on the demo is produced by **SINA's own keyless CPU pipeline**, at
build time, inside GitHub Actions (`.github/workflows/pages.yml` →
`tools/demo/build-demo-content.js`), from the prompts listed in `tools/demo/presets.js`.
The exact prompt each generator received is stored next to its output in
`demo-content/manifest.json` and shown on the page under **Provenance**.

| Output | How it is made | Notes |
|---|---|---|
| Playable games | Godot 4.7.2 headless web export of SINA's genre templates (platformer, top-down shooter, runner, tower defense) | Each build must pass its self-test and soak probe or the workflow fails |
| Music & sound effects | SINA procedural audio generator (original code) | WAV, decoded in the browser |
| 3D models | SINA procedural GLB generator (original code) | Rendered with three.js |
| Persian voice | Piper TTS 1.9.0, `fa_IR-amir-medium` voice (SHA-256 pinned) | Run as a separate program |
| Websites | SINA local website builder (same code as the in-app WEB world builder) | Shown in a sandboxed iframe |

No paid API, no API key and no secret is used to build or serve the demo.
Long-form text that a language model writes in the full product is not part of the
static preview.

## What is "coming soon"

These need a live AI model or a GPU, which a static page cannot run. The demo shows
them as **Coming soon** with a short description of how each is wired into the platform,
instead of fake results:

- **Image** — image provider pool at runtime; planned self-hosted open-licence GPU model.
- **Video** — video adapter in the provider layer; planned open-weights model on a self-hosted GPU (after licence review and hosting approval).
- **3D character** — image → 3D GPU worker adapter (built, off by default); auto-rigging planned. The CPU fallback is the procedural 3D asset shown above it.

## How to enable GitHub Pages (repository admin only)

The workflow builds and smoke-tests the demo on every pull request that touches it.
Deploying needs Pages to be switched on once, which only a repository admin can do
(the `nil6565` collaborator account is not an admin):

1. Open **Settings → Pages** in `sina6565/AI_Studio_AI`.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Re-run the latest **Public demo (GitHub Pages)** workflow on `main`
   (Actions → the workflow → *Run workflow*), or push any change under `frontend/`.

Until Pages is enabled, the deploy job is **skipped, not failed**, and the build job
leaves a notice saying so.

## Build and test locally

```bash
cd backend && npm ci && npm run build && cd ..
node tools/demo/build-demo-content.js frontend/demo-content   # needs Godot + Piper (see workflow)
cd frontend && npm ci && npm run build:demo                  # output: frontend/dist-demo
node ../.github/scripts/demo-smoke.mjs "$PWD/dist-demo" /tmp/demo-shots /AI_Studio_AI/
```

`DEMO_BASE` (default `/AI_Studio_AI/`) and `DEMO_SITE_URL` control the base path and the
absolute URLs in the Open Graph tags. The link-preview image is
`frontend/public/brand/og-demo.jpg` (1200×630, a screenshot of the demo landing).

## Credits & licences

**Inside the demo (SINA outputs and runtime):**

- Godot Engine — MIT
- three.js — MIT
- Vazirmatn font — SIL OFL 1.1
- Piper TTS — GPL-3.0, invoked as a separate program; voice `fa_IR-amir-medium` — CC0 (see `docs/TTS_PIPER.md`)
- SINA procedural audio, sprites, 3D geometry, game templates and website builder — original SINA code

**Marketing material (separate from SINA outputs):**

- Any promotional video or narration made for announcing the demo is kept **outside**
  the demo page and the repository. If it contains narration, that narration is
  *marketing/demo assets generated with Google Gemini* and is **not** a SINA output.
  Music in such videos is SINA's own procedural audio; footage is screen capture of the demo.

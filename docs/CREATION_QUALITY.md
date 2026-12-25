# Creation quality — free engines, routing and what changed (2026-12-25)

SINA runs no big model of its own. It routes each creation to free hosted engines by API and
adds its own free, keyless fallback so a job never ends empty. This page is the end-to-end audit
of each creation type, what was improved on 2026-12-25, and how to turn the extra quality on.

Nothing here costs money: every route is a free tier, a keyless service, a free ZeroGPU Space
or SINA's own CPU code. Paid routes (MiniMax, OpenAI, Stability, Replicate, NVIDIA paid) stay
behind their explicit `*_ALLOW_PAID` / `*_ENABLED` switches and are not used by default.

## Summary

| Type | Route (first → last) | Change on 2026-12-25 | Verified |
|---|---|---|---|
| Website | coding route: QwenCloud free quota → HF Qwen (opt-in) → OpenRouter `:free` → Gemini free → rest; plan → generate → sandbox build → repair | Strategist-first plan (audience / promise / proof / tone in the plan), positioning passed to every page, shared copywriting rules (hero formula, specifics, cliché ban) | Unit tests; no live build (no free LLM key in the sandbox) |
| Text / chat | Gemini free → NVIDIA (if free) → OpenRouter `:free` → HF → Cloudflare (opt-in) → … → Pollinations (keyless, last resort) → AI Horde | Pollinations moved from **first** to last resort (owner decision 2026-12-07; code still had it first) | Unit tests |
| Image | Image Pool: Cloudflare FLUX-1-schnell → Pollinations → Agnes (if on) | Persian prompts translated to English by default (free m2m100); style presets for user-picked styles; `quality: "hd"` = 8 FLUX steps | Pollinations live A/B (see below); Cloudflare not live (sandbox token lacks Workers AI scope) |
| Music | own ACE-Step Space (`HF_MUSIC_SPACE`) → **official public ACE-Step 1.5 Space** → **SINA Studio Composer** | New composer replaces the 8-bit tiled chiptune loop; ACE-Step turns on by itself when a host HF token is set; public ACE-Step Space as second engine | Composer rendered and measured in the sandbox (9 genres); ACE-Step not live (anonymous ZeroGPU limit from the sandbox IP) |
| Video | Video Router (flag `VIDEO_ROUTER_ENABLED`): own Space (`HF_VIDEO_SPACE`) → LTX-Video distilled → Wan 2.2 TI2V-5B → CogVideoX-2B → LTX-2.5; browser first, server fallback | Studio already wired (PR #273); new `POST /api/v1/video/prompt` turns any-language ideas into one English shot prompt; engines use `HF_TOKEN` when `HF_VIDEO_TOKEN` is empty; `hf-spaces/sina-video` (Wan 2.2 TI2V-5B, Apache-2.0) ready to publish | Prompt rewrite live (via the keyless text route); engines: LTX live-verified on 2026-12-25 by PR #273, not re-run (anonymous limit) |

## Website builder

- Pipeline (unchanged, already plan-before-build): `planPrompt` → validated `SitePlan` → deterministic
  design system (styles, layout, placeholders, icons) → one page per LLM call → sandbox `tsc`/esbuild
  build → static safety checks → up to N repair rounds → artifacts.
- Weak spots found: free models write generic copy ("Welcome to…", "elevate your…"); pages were written
  one by one without the site's positioning, so tone drifted between pages.
- Changes (`backend/src/website/v2/prompts.ts`):
  - the planner first decides audience, the one promise and the proof, written into `description`
    as `Audience: … Promise: … Proof: … Tone: …`, and orders sections hook → value → proof → action;
  - every page prompt carries that positioning line;
  - `COPY_RULES` (hero ≤ 8 words with a concrete outcome, verb-first button, real-sounding specifics,
    named testimonials, cliché ban) are in both the plan and page prompts.
- Not changed (owner decisions): the coding route order (QwenCloud → HF Qwen → OpenRouter flint `:free`
  → Gemini). With only `GOOGLE_API_KEY` configured, builds run on Gemini 3.5 Flash-Lite (free tier).
  Suggestion: if OpenRouter is not configured on the host, nothing changes; if it is, consider
  `CODING_PROVIDER_ORDER=qwen-cloud,huggingface,gemini,openrouter` after a side-by-side build.

## Text / chat

- `backend/src/providers/ProviderPool.ts` default order is now keyed free routes first, keyless
  Pollinations near the end, AI Horde last. Routes without a key are never registered, so an install
  with no keys still answers through Pollinations.
- `TEXT_PROVIDER_FALLBACK_ORDER` on the host overrides this. `render.yaml` (Render staging) still pins
  `cloudflare-workers-ai,pollinations` with Gemini off; SnapDeploy uses whatever its env says — check it.

## Image

- Image Pool order unchanged: Cloudflare Workers AI FLUX-1-schnell (free 10,000 neurons/day) →
  Pollinations (keyless, 1 image / 45 s per IP) → Agnes (opt-in).
- Persian → English translation before FLUX is now **on by default**
  (`CLOUDFLARE_AI_TRANSLATE_PERSIAN_PROMPTS=false` opts out); about 1 free neuron per prompt.
- `backend/src/providers/imagePrompt.ts` (Image Studio jobs only; game and 3D pipelines call providers
  directly and are untouched): a style the user picked adds that style's vocabulary after the user's own
  words; `quality: "hd"` asks FLUX for its maximum 8 steps (default 4).
- Live A/B on Pollinations (same seed, 768×512, "a cozy coffee shop interior"): a generic photo suffix
  with lens / depth-of-field words turned the room into a blurred window close-up; a neutral suffix gave a
  different but not better room. So **no suffix is added when no style is chosen**, and the photo preset
  avoids composition words. One sample only; treat presets as style control, not a quality guarantee.
  Anonymous Pollinations images also carry a small "pollinations.ai" mark despite `nologo=true`.
- FLUX.2 [klein] on Workers AI is a *partner* model (billed differently), so it is not used.
- `hf_space_image` stays retired; its token now falls back to `HF_TOKEN` if it is ever re-enabled.

## Music

### SINA Studio Composer (keyless fallback, `backend/src/providers/sinaAudio/songComposer.ts`)

The old route tiled one 8-bit, 22 kHz mono chiptune loop (13–23 s) to the requested length — the
"bad sound" the owner heard. The new composer is original SINA code (no models, samples or network):

- genres from the prompt (EN + FA): lofi, cinematic, ambient, synthwave, pop, tense, spooky, persian,
  piano (explicit `genre`/`style` on the request wins); motion moods map happy→pop, calm→ambient,
  tense→tense, epic→cinematic, spooky→spooky;
- song form fitted to the length: intro → verse → chorus → verse → chorus → bridge → chorus → outro,
  with layers entering and leaving by section energy, drum fills and crashes at section changes;
- instruments: FM electric piano, additive piano, detuned-saw pads and strings, Karplus-Strong plucks,
  santur (double course), FM bells, breathy ney, brass swells, sub / synth bass, synthesized drums
  (kick, snare, clap, hats, toms, cinematic boom, tombak dum/bak, daf);
- Persian genre: Homayun / Shur / Chahargah-like modes with real quarter tones (koron), drone instead
  of chords, 6/8 feel, santur ostinato and ney lead;
- mix: equal-power panning, kick side-chain, Freeverb-style stereo reverb, bus compressor, soft limiter
  (peak −0.8 dBFS), fades; lofi adds tape low-pass and vinyl crackle;
- output: 16-bit PCM WAV, stereo 32 kHz ≤ 30 s, mono 32 kHz ≤ 75 s, mono 22.05 kHz beyond (keeps base64
  job documents small). 30 s renders in about 0.5–2.5 s on one CPU core.
- Used by the `sina-procedural-audio` provider (music prompts) and the motion-graphics soundtrack.
  Sound effects and the in-game music loops (`backend/src/game/media/*`) are unchanged.

Measured in the sandbox (30 s each, mean / peak): lofi −13.2 / −0.8 dB, cinematic −14.1, ambient −8.6,
synthwave −12.2, pop −13.6, tense −17.1, spooky −8.9, persian −12.3, piano −13.5 dBFS. Synthesis is
still synthesis: it is a clear step up from the chiptune loop, not a replacement for ACE-Step.

### ACE-Step 1.5 (AI music with lyrics, `HfSpaceMusicProvider`)

- On when `MUSIC_PROVIDER=acestep`, **or by itself when `MUSIC_PROVIDER` is empty and a host token is
  set** (`HF_MUSIC_TOKEN`, else `HF_SPACE_TOKEN`, else `HF_TOKEN`). `MUSIC_PROVIDER=procedural` forces it off.
- Chain: SINA's own Space (`HF_MUSIC_SPACE`, empty = none) → the official public Space
  `ACE-Music/Ace-Step-v1.5` (`HF_MUSIC_PUBLIC_SPACE`, `off` disables) through its `/generation_wrapper`
  API (49 inputs read from its live schema; only caption, lyrics, language, seed, length, batch 1 and
  format are changed; XL Turbo, 8 steps, LM "thinking" stay at the Space's defaults) → composer.
- Quota, sleep, timeout or bad response moves to the next engine; safety refusals never fall back.
- The public Space's API is not a stable contract: if it changes, calls fail cleanly to the composer
  (metadata `skippedEngines`). Re-read its schema with `gradio_client` `view_api` and update
  `officialAceStepArgs`.

## Video

- Router (PR #273, `docs/VIDEO_ROUTER.md`) is already wired into the Video Studio behind
  `VIDEO_ROUTER_ENABLED`; nothing else in the old storyboard flow changed.
- New: `POST /api/v1/video/prompt` (auth, flag, 12/min) → `{ prompt, source: "llm" | "rules", translated }`.
  The free text pool rewrites the idea (any language) into one English shot description (subject,
  motion, setting, camera, light, ≤ 90 words); answers that still contain Persian, refuse, or are too
  short/long are rejected and a rule-based English cue is used instead. The Studio calls it before every
  render and keeps its own text when it fails. Live check (keyless text route): a Persian fox prompt came
  back as a 70-word English cinematic shot description.
- Engine token: `HF_VIDEO_TOKEN`, else the shared `HF_TOKEN` (server-side only, never sent to browsers).
- `hf-spaces/sina-video`: Wan 2.2 TI2V-5B (Apache-2.0) Space with the router's own-Space contract
  `/generate(prompt, negative_prompt, duration_seconds, width, height, seed)` → MP4 (24 fps, 4k+1
  frames, 30 steps), EN/FA safety screen, mock-mode CI test, workflow `HF Space - SINA Video`.

## Collaborator Hugging Face account (90nili) — status 2026-12-25

- Token works (write role, free plan, verified email). The account was **created on 2026-12-25**.
- Hugging Face refused both Spaces with HTTP 402: *"Your account must be at least 30 days old to host
  ZeroGPU Spaces for free"*, and *"hosting Gradio and Docker Spaces on free cpu-basic requires a PRO
  subscription"*. Nothing was created and nothing was bought.
- Earliest date to publish for free: **2027-01-24** (30 days). Free alternative before then: apply for a
  Hugging Face community GPU grant for the Space.
- From the sandbox the token only reaches `huggingface.co`, not `*.hf.space`, so Space calls here ran
  anonymously and hit the anonymous ZeroGPU runs limit; on the SnapDeploy host the token is sent
  directly and gives the account's 5 free GPU minutes per day.

### Turning it on (host env; the token value is added by its owner, never by an agent)

| Env | Value | Effect |
|---|---|---|
| `HF_TOKEN` (or `HF_MUSIC_TOKEN` + `HF_VIDEO_TOKEN`) | collaborator's token (read scope is enough for calling Spaces) | ACE-Step music turns on; video engines use her quota |
| `HF_MUSIC_SPACE` | `90nili/sina-music` — only after it is published (≥ 2027-01-24) | own music Space first |
| `HF_VIDEO_SPACE` | `90nili/sina-video` — only after it is published | own video Space first |
| `VIDEO_ROUTER_ENABLED` | `true` when the owner is ready | video studio uses the router |
| GitHub secret `HF_WRITE_TOKEN` | write token, added by its owner | lets the workflows publish the Spaces |

Publishing by hand once eligible: `HF_TOKEN=… python hf-spaces/publish_spaces.py sina-video sina-music`
(asks for ZeroGPU; exit code 5 = account not eligible yet, nothing changed).

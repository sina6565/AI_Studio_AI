# License and commercial-use audit — 2026-12-25

Scope: every npm package in the repository (production dependencies), the Python packages of the
Hugging Face Spaces, engines and system packages in the Docker images, fonts, images, audio, video,
3D assets, AI model weights referenced in code, and the AI providers already wired in.
Attributions are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). This is an engineering
inventory, not legal advice.

## Method

* `node tools/license-audit/audit.mjs` (original SINA script, no network) reads the committed
  `package-lock.json` files for `backend`, `frontend`, `mobile`, `backend/website-template` and
  `deploy/cloudflare`, skips dev-only entries, and falls back to the installed `package.json` /
  `LICENSE` file when the lockfile has no licence field. Result: **1,041 production entries
  (855 unique name@version)** — MIT 920, ISC 43, Apache-2.0 23, BSD-3-Clause 12, OFL-1.1 12,
  MPL-2.0 12, BSD-2-Clause 6, BlueOak-1.0.0 3, (MIT OR CC0-1.0) 2, Unlicense 2, Zlib 1,
  Python-2.0 1, CC-BY-4.0 1, (MIT OR Apache-2.0) 1, 0BSD 1, (BSD-3-Clause OR GPL-2.0) 1.
* Cross-check: `npx license-checker --production --summary` in `frontend` and `backend` agrees;
  its only `UNKNOWN` entries are the projects' own root packages (`UNLICENSED`, i.e. proprietary)
  and `webgl-constants` (`MIT*`, confirmed MIT by its LICENSE file).
* No GPL, AGPL, LGPL, SSPL, BUSL, CC-BY-NC or unknown licence was found among the npm production
  dependencies. Copyleft items exist only as separate programs in the server images (below).
* Python Space packages: PyPI metadata, read 2026-12-25. Models, voices and assets: the licence
  records already in the repo (`docs/TTS_PIPER.md`, `docs/HF_SPACES.md`, `docs/VIDEO_ROUTER.md`,
  `docs/FREE_PROVIDERS_2026-12.md`, `docs/GAME_LIBRARY.md`, the asset READMEs and manifests).

## Findings — everything that is not plain permissive

| Item | Where | License | Commercial OK? | Action |
|---|---|---|---|---|
| `lightningcss` (+11 platform binaries) 1.33.0 | mobile, via `@expo/metro-config` (build-time CSS tool) | MPL-2.0 (file-level copyleft) | Yes | Documented. Used unmodified at build time; MPL only requires source for modified MPL files. No change. |
| `node-forge` 1.4.4 | mobile, via `@expo/cli` / `@expo/code-signing-certificates` (tooling) | BSD-3-Clause OR GPL-2.0 | Yes (take BSD-3-Clause) | Documented; we elect BSD-3-Clause. |
| `caniuse-lite` | mobile, via `browserslist` (build-time) | CC-BY-4.0 (data) | Yes, with attribution | Attribution in THIRD_PARTY_NOTICES.md. |
| `argparse` 2.0.1 | mobile, via `js-yaml` | Python-2.0 (PSF) | Yes | Documented. |
| `graceful-fs`, `minimatch`, `sax` | mobile | BlueOak-1.0.0 | Yes | Permissive; listed. |
| `webgl-constants` 1.1.1 | frontend (three.js helpers) | no `license` field; LICENSE file is MIT | Yes | Audit script now reads the LICENSE file. |
| `@fontsource/*`, `@fontsource-variable/*`, Vazirmatn TTF | frontend, website template, Godot runner | SIL OFL-1.1 | Yes (fonts can't be sold on their own) | Keep OFL text with redistributed fonts (already shipped for Vazirmatn). |
| `piper-tts` 1.9.x + espeak-ng data | `deploy/full/Dockerfile`, `deploy/snapdeploy/engine.Dockerfile` | GPL-3.0-or-later | Yes as a hosted, separate process | Documented (docs/TTS_PIPER.md). If an image is ever distributed: ship GPL text + source offer. Not AGPL, so hosting is not distribution. |
| LAME, FFmpeg (Debian), Chromium | engine / motion-graphics images | LGPL-2.0; LGPL/GPL; BSD + others | Yes as hosted separate processes | Documented. Same rule if images are distributed. |
| `imageio-ffmpeg` (bundled FFmpeg binary) | `hf-spaces/sina-video` | BSD-2-Clause wrapper + FFmpeg's LGPL/GPL | Yes (hosted Space) | Documented. |
| Piper voice `fa_IR-amir-medium` (default) | Persian TTS | CC0 card; speaker/podcast consent undocumented; not on Piper's commercial list | **Risk — owner decision** | Before charging money for Persian audio: accept the risk or get written permission from Datacula / the speaker, or set `PIPER_ENABLED=false`. |
| Piper voices `ganji`, `ganji_adabi`, `reza_ibrahim` | voice catalog | lessac-derived (non-commercial) | **No** | Already off (`PIPER_ALLOW_NONCOMMERCIAL_VOICES=false`); must stay off in production. |
| Piper voices `gyro`, `magnoliasis` | voice catalog | unknown / no rights | **No** | Already never served. |
| LTX-Video 0.9.8 distilled, LTX-2.5 (Lightricks Spaces) | video router | LTXV Open Weights / LTX-2 Community licence | Yes **only under USD 10M annual revenue** | Documented; re-check if revenue grows. |
| CogVideoX-5b | video router | CogVideoX licence (registration for commercial use) | No (until registered) | Already disabled. |
| Third-party public HF Spaces (Lightricks, AlekseyCalvin/FastWan, zai-org) | video router | Space code licence often undeclared; shared ZeroGPU quota | Model OK; **service dependency risk** | Documented. Prefer SINA's own `sina-video` Space for production. |
| `sina-own-space` / `HF_VIDEO_SPACE`, game library dataset `90nili/sina-game-library`, Spaces under `sinasaket3535/*` | HF accounts | — | **Ownership risk** | These run under accounts that are not `sina6565`; document control of those accounts in the ownership record or move them to an owner-controlled account/org. |
| NVIDIA NIM (build.nvidia.com) | provider adapter | NVIDIA API Trial Terms ("without use … in production") | **No in production** | Already off by default (`NVIDIA_NIM_ENABLED=false`); keep off. |
| AI Horde | image/text adapter (off by default) | community workers; each model's licence applies (SD = CreativeML OpenRAIL-M; some community models are non-commercial) | Conditional | If enabled, pin `AI_HORDE_IMAGE_MODELS` / `AI_HORDE_TEXT_MODELS` to models with commercial licences. |
| Pollinations (keyless, last resort) | text/image | terms not re-verified (pricing page moved) | **Unverified** | Re-verify terms before relying on it for paid users. |
| Google Gemini API free tier | text | Google API terms; free tier may use content to improve products; apps serving EEA/UK/CH must use paid services | Conditional | Documented; disclose in Privacy Policy "AI processing" (already general). |
| OpenRouter `:free`, Groq, Cloudflare Workers AI, HF Spaces, OpenAI/Stability/Replicate/MiniMax/Qwen (paid, key-gated) | providers | each provider's terms + each model's licence | Yes (per docs/FREE_PROVIDERS_2026-12.md) | No change. Note: US providers may restrict access from sanctioned regions — a service-availability risk for users in Iran. |
| RMBG-2.0, nvdiffrast, Roblox Cube 3D, TRELLIS-based pipelines | rejected candidates | non-commercial / research-only | No | Already excluded (docs/ASSET_3D_PIPELINE.md, docs/HF_SPACES.md). |
| MonkeyCode (concept only) | website builder loop | AGPL-3.0 | n/a — no code used | Clean-room note already in docs/WEBSITE_CREATION.md. |
| Kenney / Poly Haven / ambientCG / OpenGameArt CC0 / three.js RobotExpressive | 3D library + game library | CC0-1.0 | Yes | Enforced by tests; credits listed anyway. |
| Lucide icons | website builder | ISC | Yes | Licence file shipped. |
| Project media (sfx, music loops, showcase, brand, stage, intro film) | frontend/mobile | project-owned (synthesised or generated for SINA) | Yes | Generated images/videos: keep the generation records; AI-generated media may not be copyrightable everywhere. |

Nothing had to be replaced: no trivial-and-safe swap was needed because every non-permissive item
is either build-time tooling, a separately run hosted program, already disabled, or an owner
decision (Persian voice, revenue thresholds, account ownership).

## The repository's own LICENSE

`LICENSE` is a **proprietary "all rights reserved" notice**: "Copyright (c) 2026 M. Safarpour
(Mehdi Safarpour). All rights reserved", no licence granted, third-party materials keep their own
licences, trademarks reserved, no warranty. It fits a commercial closed-source product. Not changed.
Notes for the owner: (1) it spells the first name "Mehdi" while the legal pages now use
"Mahdi Safarpour (M. Safarpour)" as instructed — same name, two transliterations; pick one for
contracts and store listings; (2) its line about viewing "this public repository through GitHub's
service" becomes moot once the repository is private (harmless); (3) package manifests say
`"license": "UNLICENSED"`, consistent with it.

## Re-running

```bash
(cd frontend && npm ci) ; (cd backend && npm ci) ; (cd mobile && npm ci)   # optional: fuller copyright lines
node tools/license-audit/audit.mjs                                           # summary + items needing review
node tools/license-audit/audit.mjs --notices /tmp/deps.md                    # table for THIRD_PARTY_NOTICES.md §6
```

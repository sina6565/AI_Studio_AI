# Third-Party Notices — SINA AI STUDIO

SINA AI STUDIO © 2026 Mahdi Safarpour (M. Safarpour). All rights reserved (see [LICENSE](LICENSE)).

SINA AI STUDIO includes or uses the third-party software, fonts, media, models and services listed
below. They are **not** covered by the project's proprietary notice: each stays under its own
licence, and those licences and notices are retained here and in the files shipped with each
component. Findings and risks are in [docs/LICENSE_AUDIT.md](docs/LICENSE_AUDIT.md).

* Generated: 2026-12-25 by `node tools/license-audit/audit.mjs --notices` from the committed
  `package-lock.json` files (production dependencies only; dev-only packages excluded) plus each
  installed package's `LICENSE` file for the copyright line. Re-run after dependency changes.
* The full licence text of every npm package is in its own `LICENSE`/`COPYING` file inside
  `node_modules/<package>/` and is carried into the web bundle's and app's source-available
  packages. When distributing a build, keep these notices with it.

## 1. Engines, runtimes and system components

| Component | Where | Licence | Notes |
|---|---|---|---|
| Godot Engine 4.x (web export templates) | game builder / exported games | MIT | Keep the Godot copyright + MIT notice with exported games. |
| piper-tts 1.9.x (OHF-Voice/piper1-gpl) + bundled espeak-ng data | `deploy/full/Dockerfile`, `deploy/snapdeploy/engine.Dockerfile` | GPL-3.0-or-later | Run unmodified as a separate process (no linking). If a Docker image is ever *distributed*, ship the GPL text and the source offer: https://github.com/OHF-Voice/piper1-gpl/tree/v1.9.0 (see docs/TTS_PIPER.md). |
| onnxruntime | Piper venv | MIT | |
| LAME (`lame`) | Debian package in the engine images | LGPL-2.0 | Separate process. |
| FFmpeg, Chromium | Debian packages in the motion-graphics image | LGPL/GPL (FFmpeg build), BSD-style + others (Chromium) | Separate processes, hosted only. |

## 2. Fonts

| Font | Source | Licence |
|---|---|---|
| Vazirmatn (Saber Rastikerdar / Vazirmatn Project Authors) | `@fontsource/vazirmatn`, `@fontsource-variable/vazirmatn`, `tools/godot-engine-runner/assets/fonts/Vazirmatn-Bold.ttf` (+ `Vazirmatn-OFL.txt`) | SIL OFL-1.1 |
| Orbitron, Space Grotesk, Instrument Serif | `@fontsource/*` (frontend) | SIL OFL-1.1 |
| Fraunces, Inter, JetBrains Mono, Manrope, Nunito, Playfair Display, Space Grotesk, Vazirmatn | `@fontsource-variable/*` (generated-website template) | SIL OFL-1.1 |
| DejaVu (fonts-dejavu-core) | motion-graphics image | Bitstream Vera / DejaVu licence (permissive) |

OFL fonts may be embedded in commercial products; the font files must not be sold on their own and
the OFL text must accompany redistributed font files.

## 3. Media and 3D assets

| Asset set | Author / source | Licence |
|---|---|---|
| SINA CC0 3D library (56 assets, `tools/godot-engine-runner/assets/library3d/`) | Kenney (www.kenney.nl); Poly Haven (Greg Zaal, Jarod Guest); ambientCG (Lennart Demes) | CC0-1.0 — per-pack licence texts in `tools/godot-engine-runner/assets/library3d/LICENSES/` |
| SINA Game Library (5,751 items, HF dataset `90nili/sina-game-library`, catalog `backend/src/gameLibrary/manifest.json`) | Kenney, Poly Haven, ambientCG, OpenGameArt CC0 entries (authors per item, e.g. Joth, yd, RandomMind), three.js RobotExpressive (Tomás Laulhé / Quaternius; modifications Don McCurdy), Vazirmatn | CC0-1.0; fonts OFL-1.1 (enforced by `backend/tests/game-library.test.ts`) |
| Lucide icons (website builder) | Lucide Icons and Contributors | ISC — `backend/src/website/v2/licenses/LUCIDE-LICENSE.txt` |
| UI sounds and music loops (`frontend/public/sfx`, `mobile/assets/sfx`) | synthesised by project code (docs/SOUND_DESIGN.md) | project-owned |
| Showcase / brand / stage images and videos (`frontend/public/*`, `mobile/assets/*`) | captured from SINA's own builds or generated for SINA (mobile/assets/showcase/README.md) | project-owned |
| Room-design rules (re-implemented, no files copied) | build-3d-game-rooms v0.3.3, © 2026 tabutyn | MIT — `docs/third_party/build-3d-game-rooms-LICENSE.md` |

### Data: disposable-email-domains blocklist

| Data | Where | Licence | Notes |
|---|---|---|---|
| disposable-email-domains (`disposable_email_blocklist.conf`, commit `a7b03dbc9bcd8ea7ce5ad892507096a4493fe56a`, fetched 2026-12-25; 12,731 domains, converted to JSON) | `backend/src/auth/antiAbuse/disposableDomains.json` | CC0-1.0 (public domain dedication) | https://github.com/disposable-email-domains/disposable-email-domains. No attribution required; given as a courtesy. Used to block temporary inboxes at sign-up (docs/ANTI_ABUSE.md). |

## 4. AI models (weights are downloaded at run time, not stored in this repository)

| Model | Used by | Licence (per its model card / repo docs) |
|---|---|---|
| Piper voice `fa_IR-amir-medium` (default) | Persian TTS | CC0 card (Datacula) — speaker-consent caveat, see docs/TTS_PIPER.md |
| Piper voices `fa_IR-ganji`, `ganji_adabi`, `reza_ibrahim` | off by default (`PIPER_ALLOW_NONCOMMERCIAL_VOICES=false`) | lessac-derived → non-commercial |
| Piper voices `fa_IR-gyro`, `fa_IR-magnoliasis` | never served | unknown / no rights granted |
| stabilityai/TripoSR (+ VAST-AI-Research/TripoSR code, facebook/dino-vitb16 config) | `hf-spaces/sina-3d` | MIT / Apache-2.0 |
| rembg + U²-Net `u2net` | `hf-spaces/sina-3d` | MIT / Apache-2.0 |
| Tongyi-MAI/Z-Image-Turbo | `hf-spaces/sina-image` | Apache-2.0 |
| facebook/m2m100_418M | `hf-spaces/sina-image` (fa→en prompts) | MIT |
| Falconsai/nsfw_image_detection | `hf-spaces/sina-image` | Apache-2.0 |
| ACE-Step 1.5 XL Turbo (`ACE-Music/acestep-v15-xl-turbo-diffusers`), Qwen3-Embedding-0.6B | `hf-spaces/sina-music`, music provider | MIT; Apache-2.0 |
| Wan-AI/Wan2.2-TI2V-5B-Diffusers | `hf-spaces/sina-video` | Apache-2.0 |
| Third-party video Spaces (LTX-Video 0.9.8 distilled, LTX-2.5, FastWan2.2, CogVideoX-2b) | `backend/src/video/registry.ts` | LTXV Open Weights / LTX-2 Community (royalty-free under USD 10M revenue); Apache-2.0 |
| Cloudflare Workers AI `flux-1-schnell`, Whisper | image / STT | Apache-2.0 / MIT (served under Cloudflare's terms) |

## 5. Python packages in the Hugging Face Spaces (`hf-spaces/*/requirements.txt`)

Licences from PyPI metadata, read 2026-12-25:

| Package | Licence |
|---|---|
| torch | BSD-3-Clause family (PyPI expression: Apache-2.0 AND BSD-2/3-Clause AND BSL-1.0 AND ISC AND MIT AND Zlib) |
| transformers, diffusers, accelerate, huggingface_hub, gradio_client, spaces, sentencepiece, safetensors, ftfy | Apache-2.0 |
| omegaconf, scikit-image, soundfile | BSD-3-Clause |
| numpy | BSD-3-Clause (+ 0BSD, MIT, Zlib, CC0-1.0 parts) |
| einops, trimesh, rembg | MIT |
| pillow | MIT-CMU (HPND) |
| imageio, imageio-ffmpeg | BSD-2-Clause (imageio-ffmpeg wheels bundle an FFmpeg executable under FFmpeg's own LGPL/GPL licence) |

## 6. npm production dependencies

Projects scanned: `backend`, `frontend`, `mobile`, `backend/website-template`, `deploy/cloudflare`
(the root `package-lock.json` is empty; `tools/game-library` is an offline rebuild tool without a
lockfile and is not shipped). Where no copyright line could be read (package not installed locally,
or no `LICENSE` file), the entry says "see the package LICENSE file".

| Package | Version | License | Used in | Copyright / author |
|---|---|---|---|---|
| @babel/code-frame | 7.29.7 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/code-frame | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/compat-data | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/core | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/generator | 7.29.8 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/generator | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-annotate-as-pure | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-compilation-targets | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-create-class-features-plugin | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-create-regexp-features-plugin | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-define-polyfill-provider | 0.6.8 | MIT | mobile | Copyright (c) 2014-present Nicolò Ribaudo and other contributors |
| @babel/helper-globals | 7.29.7 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-globals | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-member-expression-to-functions | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-module-imports | 7.29.7 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-module-imports | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-module-transforms | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-optimise-call-expression | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-plugin-utils | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-remap-async-to-generator | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-replace-supers | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-skip-transparent-expression-wrappers | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-string-parser | 7.29.7 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-string-parser | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-validator-identifier | 7.29.7 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-validator-identifier | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-validator-option | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helper-wrap-function | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/helpers | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/parser | 7.29.9 | MIT | frontend | Author: The Babel Team (https://babel.dev/team) |
| @babel/parser | 7.29.17 | MIT | mobile | Author: The Babel Team (https://babel.dev/team) |
| @babel/plugin-proposal-decorators | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-proposal-export-default-from | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-decorators | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-dynamic-import | 7.8.3 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-export-default-from | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-flow | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-jsx | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-nullish-coalescing-operator | 7.8.3 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-optional-chaining | 7.8.3 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-syntax-typescript | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-async-generator-functions | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-async-to-generator | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-block-scoping | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-class-properties | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-class-static-block | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-classes | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-destructuring | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-export-namespace-from | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-flow-strip-types | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-for-of | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-logical-assignment-operators | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-modules-commonjs | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-named-capturing-groups-regex | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-nullish-coalescing-operator | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-object-rest-spread | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-optional-catch-binding | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-optional-chaining | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-parameters | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-private-methods | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-private-property-in-object | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-react-display-name | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-react-jsx | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-react-jsx-development | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-react-pure-annotations | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-runtime | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-typescript | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/plugin-transform-unicode-regex | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/preset-typescript | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/runtime | 7.29.10 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/runtime | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/template | 7.29.7 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/template | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/traverse | 7.29.10 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/traverse | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/types | 7.29.8 | MIT | frontend | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @babel/types | 7.29.17 | MIT | mobile | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| @colors/colors | 1.6.1 | MIT | backend | Author: DABH |
| @colors/colors | 1.6.0 | MIT | backend | Author: DABH |
| @dabh/diagnostics | 2.0.9 | MIT | backend | Copyright (c) 2015 Arnout Kazemier, Martijn Swaagman, the Contributors. |
| @emotion/babel-plugin | 11.13.5 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/cache | 11.14.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/hash | 0.9.2 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/is-prop-valid | 1.4.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/memoize | 0.9.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/react | 11.14.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/serialize | 1.3.3 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/sheet | 1.4.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/styled | 11.14.1 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/unitless | 0.10.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/use-insertion-effect-with-fallbacks | 1.2.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/utils | 1.4.2 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @emotion/weak-memoize | 0.4.0 | MIT | frontend | Copyright (c) Emotion team and other contributors |
| @expo/cli | 58.1.23 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/code-signing-certificates | 0.0.7 | MIT | mobile | Copyright (c) 2020-present 650 Industries, Inc. (aka Expo) |
| @expo/config | 58.0.13 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/config-plugins | 58.0.14 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/config-types | 58.0.3 | MIT | mobile | Copyright (c) 2020-present 650 Industries, Inc. (aka Expo) |
| @expo/devcert | 1.2.2 | MIT | mobile | Copyright (c) 2017 Dave Wasmer |
| @expo/devtools | 58.0.2 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/dom-webview | 58.0.2 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/env | 2.6.0 | MIT | mobile | Copyright (c) 2023-present 650 Industries, Inc. (aka Expo) |
| @expo/fingerprint | 0.22.0 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/image-utils | 0.12.7 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/inline-modules | 0.2.11 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/json-file | 11.2.1 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/local-build-cache-provider | 58.0.13 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/log-box | 58.0.15 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/log-box-utils | 58.0.2 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/metro | 58.1.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| @expo/metro-config | 58.0.25 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/metro-file-map | 58.0.8 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/modules-macros-linux-arm64 | 0.33.0 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/modules-macros-linux-x64 | 0.33.0 | MIT | mobile | see the package LICENSE file |
| @expo/modules-macros-win32-arm64 | 0.33.0 | MIT | mobile | see the package LICENSE file |
| @expo/modules-macros-win32-x64 | 0.33.0 | MIT | mobile | see the package LICENSE file |
| @expo/osascript | 2.8.1 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/package-manager | 1.14.2 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/platforms | 58.0.1 | MIT | mobile | Copyright (c) 2023-present 650 Industries, Inc. (aka Expo) |
| @expo/plist | 0.10.2 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/prebuild-config | 58.0.21 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/require-utils | 58.0.6 | MIT | mobile | Copyright (c) 2025-present 650 Industries, Inc. (aka Expo) |
| @expo/router-server | 58.0.25 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| @expo/schema-utils | 58.0.3 | MIT | mobile | Copyright (c) 2025-present 650 Industries, Inc. (aka Expo) |
| @expo/sdk-runtime-versions | 1.0.1 | MIT | mobile | Copyright (c) 2025-present 650 Industries, Inc. (aka Expo) |
| @expo/spawn-async | 1.8.0 | MIT | mobile | Copyright (c) 2015 650 Industries |
| @expo/sudo-prompt | 9.3.2 | MIT | mobile | Copyright (c) 2015 Joran Dirk Greef |
| @expo/ws-tunnel | 2.1.1 | MIT | mobile | Copyright (c) 2025-present 650 Industries, Inc. (aka Expo) |
| @expo/xcpretty | 4.4.7 | MIT | mobile | Copyright (c) 2013-2016 Marin Usalj |
| @fontsource-variable/fraunces | 5.3.2 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/inter | 5.3.2 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/jetbrains-mono | 5.3.1 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/manrope | 5.3.2 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/nunito | 5.3.1 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/playfair-display | 5.3.1 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/space-grotesk | 5.3.1 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource-variable/vazirmatn | 5.3.1 | OFL-1.1 | backend/website-template | see the package LICENSE file |
| @fontsource/instrument-serif | 5.3.1 | OFL-1.1 | frontend | see the package LICENSE file |
| @fontsource/orbitron | 5.3.1 | OFL-1.1 | frontend | Copyright 2018 The Orbitron Project Authors (https://github.com/theleagueof/orbitron) |
| @fontsource/space-grotesk | 5.3.1 | OFL-1.1 | frontend | Copyright 2020 The Space Grotesk Project Authors (https://github.com/floriankarsten/space-grotesk) |
| @fontsource/vazirmatn | 5.3.1 | OFL-1.1 | frontend | Copyright 2015 The Vazirmatn Project Authors (https://github.com/rastikerdar/vazirmatn) |
| @gradio/client | 2.9.0 | ISC | frontend | (c) You must retain, in the Source form of any Derivative Works |
| @hono/node-server | 2.1.13 | MIT | backend | Copyright (c) 2022 - present, Yusuke Wada and Hono contributors |
| @ioredis/commands | 1.10.0 | MIT | backend | Copyright (c) 2022 Zihua Li |
| @isaacs/ttlcache | 1.4.1 | ISC | mobile | Copyright (c) 2022-2023 - Isaac Z. Schlueter and Contributors |
| @jest/schemas | 29.6.3 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| @jest/types | 29.6.3 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| @jridgewell/gen-mapping | 0.3.13 | MIT | frontend, mobile | Copyright 2024 Justin Ridgewell <justin@ridgewell.name> |
| @jridgewell/remapping | 2.3.5 | MIT | mobile | Copyright 2024 Justin Ridgewell <justin@ridgewell.name> |
| @jridgewell/resolve-uri | 3.1.2 | MIT | frontend | Copyright 2019 Justin Ridgewell <jridgewell@google.com> |
| @jridgewell/resolve-uri | 3.1.3 | MIT | mobile | Copyright 2019 Justin Ridgewell <jridgewell@google.com> |
| @jridgewell/source-map | 0.3.11 | MIT | mobile | Copyright 2024 Justin Ridgewell <justin@ridgewell.name> |
| @jridgewell/sourcemap-codec | 1.6.0 | MIT | frontend, mobile | Copyright 2024 Justin Ridgewell <justin@ridgewell.name> |
| @jridgewell/trace-mapping | 0.3.31 | MIT | frontend, mobile | Copyright 2024 Justin Ridgewell <justin@ridgewell.name> |
| @mediapipe/tasks-vision | 0.10.17 | Apache-2.0 | frontend | Author: mediapipe@google.com |
| @modelcontextprotocol/sdk | 1.32.3 | MIT | backend | Copyright (c) 2024 Anthropic, PBC |
| @mongodb-js/saslprep | 1.6.5 | MIT | backend | Copyright (c) 2014 Dmitry Tsvettsikh |
| @mongodb-js/saslprep | 1.6.6 | MIT | deploy/cloudflare | see the package LICENSE file |
| @monogrid/gainmap-js | 3.7.2 | MIT | frontend | Copyright (c) 2023 MONOGRID |
| @msgpackr-extract/msgpackr-extract-darwin-arm64 | 3.0.4 | MIT | backend | see the package LICENSE file |
| @msgpackr-extract/msgpackr-extract-darwin-x64 | 3.0.4 | MIT | backend | see the package LICENSE file |
| @msgpackr-extract/msgpackr-extract-linux-arm | 3.0.4 | MIT | backend | see the package LICENSE file |
| @msgpackr-extract/msgpackr-extract-linux-arm64 | 3.0.4 | MIT | backend | Author: Kris Zyp |
| @msgpackr-extract/msgpackr-extract-linux-x64 | 3.0.4 | MIT | backend | see the package LICENSE file |
| @msgpackr-extract/msgpackr-extract-win32-x64 | 3.0.4 | MIT | backend | see the package LICENSE file |
| @mui/core-downloads-tracker | 5.18.0 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/icons-material | 5.18.0 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/material | 5.18.0 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/private-theming | 5.17.1 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/styled-engine | 5.18.0 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/system | 5.18.0 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/types | 7.2.24 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @mui/utils | 5.17.1 | MIT | frontend | Copyright (c) 2014 Call-Em-All |
| @noxcturnal/noxcturnal-darwin-arm64 | 0.2.2 | MIT | mobile | see the package LICENSE file |
| @noxcturnal/noxcturnal-darwin-x64 | 0.2.2 | MIT | mobile | see the package LICENSE file |
| @noxcturnal/noxcturnal-linux-arm64-gnu | 0.2.2 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| @noxcturnal/noxcturnal-linux-arm64-musl | 0.2.2 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| @noxcturnal/noxcturnal-linux-x64-gnu | 0.2.2 | MIT | mobile | see the package LICENSE file |
| @noxcturnal/noxcturnal-linux-x64-musl | 0.2.2 | MIT | mobile | see the package LICENSE file |
| @noxcturnal/noxcturnal-win32-arm64-msvc | 0.2.2 | MIT | mobile | see the package LICENSE file |
| @noxcturnal/noxcturnal-win32-x64-msvc | 0.2.2 | MIT | mobile | see the package LICENSE file |
| @oxc-project/types | 0.154.0 | MIT | mobile | Copyright (c) 2024-present VoidZero Inc. & Contributors |
| @popperjs/core | 2.11.8 | MIT | frontend | Copyright (c) 2019 Federico Zivolo |
| @react-native-async-storage/async-storage | 2.2.0 | MIT | mobile | Copyright (c) 2015-present, Facebook, Inc. |
| @react-native/asset-utils | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/babel-plugin-codegen | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/codegen | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/community-cli-plugin | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/debugger-frontend | 0.88.1 | BSD-3-Clause | mobile | see the package LICENSE file |
| @react-native/debugger-shell | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/dev-middleware | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/gradle-plugin | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/js-polyfills | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/normalize-colors | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-native/virtualized-lists | 0.88.1 | MIT | mobile | see the package LICENSE file |
| @react-navigation/bottom-tabs | 7.22.1 | MIT | mobile | Copyright (c) 2017 React Navigation Contributors |
| @react-navigation/core | 7.25.1 | MIT | mobile | Copyright (c) 2017 React Navigation Contributors |
| @react-navigation/elements | 2.9.47 | MIT | mobile | Copyright (c) 2017 React Navigation Contributors |
| @react-navigation/native | 7.5.3 | MIT | mobile | Copyright (c) 2017 React Navigation Contributors |
| @react-navigation/native-stack | 7.21.2 | MIT | mobile | Copyright (c) 2017 React Navigation Contributors |
| @react-navigation/routers | 7.6.6 | MIT | mobile | Copyright (c) 2017 React Navigation Contributors |
| @react-spring/animated | 9.7.5 | MIT | frontend | Copyright (c) 2018-present Paul Henschel, react-spring, all contributors |
| @react-spring/core | 9.7.5 | MIT | frontend | Copyright (c) 2018-present Paul Henschel, react-spring, all contributors |
| @react-spring/rafz | 9.7.5 | MIT | frontend | Copyright (c) 2018-present Paul Henschel, react-spring, all contributors |
| @react-spring/shared | 9.7.5 | MIT | frontend | Copyright (c) 2018-present Paul Henschel, react-spring, all contributors |
| @react-spring/three | 9.7.5 | MIT | frontend | Copyright (c) 2018-present Paul Henschel, react-spring, all contributors |
| @react-spring/types | 9.7.5 | MIT | frontend | Copyright (c) 2018-present Paul Henschel, react-spring, all contributors |
| @react-three/drei | 9.122.0 | MIT | frontend | Copyright (c) 2020 react-spring |
| @react-three/fiber | 8.18.0 | MIT | frontend | Author: Paul Henschel (https://github.com/drcmda) |
| @react-three/postprocessing | 2.19.1 | MIT | frontend | Copyright (c) 2020 react-spring |
| @redis/bloom | 1.2.0 | MIT | backend | see the package LICENSE file |
| @redis/client | 1.6.1 | MIT | backend | see the package LICENSE file |
| @redis/graph | 1.1.1 | MIT | backend | see the package LICENSE file |
| @redis/json | 1.0.7 | MIT | backend | see the package LICENSE file |
| @redis/search | 1.2.0 | MIT | backend | see the package LICENSE file |
| @redis/time-series | 1.1.0 | MIT | backend | see the package LICENSE file |
| @reduxjs/toolkit | 1.9.7 | MIT | frontend | Copyright (c) 2018 Mark Erikson |
| @sinclair/typebox | 0.27.12 | MIT | mobile | Copyright (c) 2017-2023 Haydn Paterson (sinclair) <haydn.developer@gmail.com> |
| @so-ric/colorspace | 1.1.6 | MIT | backend | Copyright (c) 2015 Arnout Kazemier, Martijn Swaagman, the Contributors. |
| @standard-schema/spec | 1.1.0 | MIT | backend | Copyright (c) 2024 Colin McDonnell |
| @tweenjs/tween.js | 23.1.3 | MIT | frontend | Copyright (c) 2010-2012 Tween.js authors. |
| @types/babel__core | 7.20.5 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/babel__generator | 7.27.0 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/babel__template | 7.4.4 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/babel__traverse | 7.28.0 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/connect | 3.4.38 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/draco3d | 1.4.10 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/hoist-non-react-statics | 3.3.7 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/istanbul-lib-coverage | 2.0.6 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/istanbul-lib-report | 3.0.3 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/istanbul-reports | 3.0.4 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/node | 26.6.11 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/offscreencanvas | 2019.7.3 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/parse-json | 4.0.2 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/prop-types | 15.7.15 | MIT | frontend, backend/website-template | Copyright (c) Microsoft Corporation. |
| @types/react | 18.3.31 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/react | 19.3.3 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/react | 18.3.32 | MIT | backend/website-template | see the package LICENSE file |
| @types/react-dom | 18.3.7 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/react-reconciler | 0.26.7 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/react-reconciler | 0.28.9 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/react-transition-group | 4.4.12 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/source-map | 0.5.2 | MIT | mobile | Copyright (c) Microsoft Corporation. All rights reserved. |
| @types/stats.js | 0.17.4 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/three | 0.170.0 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/triple-beam | 1.3.5 | MIT | backend | Copyright (c) Microsoft Corporation. |
| @types/use-sync-external-store | 0.0.3 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/webidl-conversions | 7.0.3 | MIT | backend, deploy/cloudflare | Copyright (c) Microsoft Corporation. |
| @types/webxr | 0.5.24 | MIT | frontend | Copyright (c) Microsoft Corporation. |
| @types/whatwg-url | 13.0.0 | MIT | backend, deploy/cloudflare | Copyright (c) Microsoft Corporation. |
| @types/ws | 7.4.7 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/yargs | 17.0.35 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @types/yargs-parser | 21.0.3 | MIT | mobile | Copyright (c) Microsoft Corporation. |
| @ungap/structured-clone | 1.4.0 | ISC | mobile | Copyright (c) 2021, Andrea Giammarchi, @WebReflection |
| @use-gesture/core | 10.3.1 | MIT | frontend | Copyright (c) 2018-present Paul Henschel <drcmda@gmail.com> |
| @use-gesture/react | 10.3.1 | MIT | frontend | Copyright (c) 2018-present Paul Henschel <drcmda@gmail.com> |
| @webgpu/types | 0.1.74 | BSD-3-Clause | frontend | Copyright 2022 WebGPU Developers |
| @xmldom/xmldom | 0.8.15 | MIT | mobile | Copyright 2019 - present Christopher J. Brody and other contributors, as listed in: https://github.com/xmldom/xmldom/graphs/contributors |
| @xmldom/xmldom | 0.9.12 | MIT | mobile | Copyright 2019 - present Christopher J. Brody and other contributors, as listed in: https://github.com/xmldom/xmldom/graphs/contributors |
| 2g | 1.0.1 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| accepts | 2.0.0 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| accepts | 1.3.8 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| acorn | 8.19.0 | MIT | mobile | see the package LICENSE file |
| agent-base | 6.0.2 | MIT | backend, frontend, mobile | Author: Nathan Rajlich <nathan@tootallnate.net> (http://n8.io/) |
| agent-base | 7.1.4 | MIT | mobile | Copyright (c) 2013 Nathan Rajlich <nathan@tootallnate.net> |
| agent-cli-detector | 0.1.8 | MIT | mobile | Copyright (c) 2026 David Mokos |
| ajv | 8.20.0 | MIT | backend | Copyright (c) 2015-2021 Evgeny Poberezkin |
| ajv-formats | 3.0.1 | MIT | backend | Copyright (c) 2020 Evgeny Poberezkin |
| anser | 1.4.10 | MIT | mobile | Copyright (c) 2012-20 Ionică Bizău <bizauionica@gmail.com> (https://ionicabizau.net) |
| ansi-escapes | 4.3.2 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| ansi-regex | 5.0.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| ansi-regex | 4.1.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| ansi-styles | 4.3.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| ansi-styles | 3.2.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| ansi-styles | 5.2.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| arg | 5.0.2 | MIT | mobile | Copyright (c) 2021 Vercel, Inc. |
| argparse | 2.0.1 | Python-2.0 | mobile | Copyright (c) 1991 - 1995, Stichting Mathematisch Centrum Amsterdam, |
| array-flatten | 1.1.1 | MIT | backend | Copyright (c) 2014 Blake Embrey (hello@blakeembrey.com) |
| asap | 2.0.6 | MIT | mobile | Copyright 2009–2014 Contributors. All rights reserved. |
| async | 3.2.6 | MIT | backend | Copyright (c) 2010-2018 Caolan McMahon |
| asynckit | 0.4.0 | MIT | backend, frontend, mobile | Copyright (c) 2016 Alex Indigo |
| axios | 1.22.0 | MIT | backend, mobile | Author: Matt Zabriskie |
| axios | 1.20.0 | MIT | frontend | Author: Matt Zabriskie |
| babel-plugin-macros | 3.1.0 | MIT | frontend | Copyright (c) 2020 Kent C. Dodds |
| babel-plugin-polyfill-corejs2 | 0.4.17 | MIT | mobile | Copyright (c) 2014-present Nicolò Ribaudo and other contributors |
| babel-plugin-polyfill-corejs3 | 0.13.0 | MIT | mobile | Copyright (c) 2014-present Nicolò Ribaudo and other contributors |
| babel-plugin-polyfill-regenerator | 0.6.8 | MIT | mobile | Copyright (c) 2014-present Nicolò Ribaudo and other contributors |
| babel-plugin-react-compiler | 1.0.0 | MIT | mobile | see the package LICENSE file |
| babel-plugin-react-native-web | 0.21.4 | MIT | mobile | Copyright (c) Nicolas Gallagher. |
| babel-plugin-syntax-hermes-parser | 0.36.1 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| babel-plugin-transform-flow-enums | 0.0.2 | MIT | mobile | Copyright (c) Facebook, Inc. and its affiliates. |
| babel-preset-expo | 58.0.28 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| balanced-match | 4.0.4 | MIT | mobile | see the package LICENSE file |
| base64-js | 1.5.1 | MIT | frontend, mobile | Copyright (c) 2014 Jameson Little |
| baseline-browser-mapping | 2.11.42 | Apache-2.0 | mobile | (c) You must retain, in the Source form of any Derivative Works |
| basic-auth | 2.0.1 | MIT | backend | Copyright (c) 2013 TJ Holowaychuk |
| bcryptjs | 2.4.3 | MIT | backend | Copyright (c) 2012 Nevins Bartolomeo <nevins.bartolomeo@gmail.com> |
| bidi-js | 1.1.0 | MIT | frontend | Copyright (c) 2021 Jason Johnston |
| big-integer | 1.6.52 | Unlicense | mobile | Author: Peter Olson <peter.e.c.olson+npm@gmail.com> |
| body-parser | 2.4.0 | MIT | backend | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| body-parser | 1.20.9 | MIT | backend | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| bplist-creator | 0.1.0 | MIT | mobile | Copyright (c) 2012 Near Infinity Corporation |
| bplist-parser | 0.3.1 | MIT | mobile | Author: Joe Ferner <joe.ferner@nearinfinity.com> |
| brace-expansion | 5.1.2 | MIT | mobile | Copyright Julian Gruber <julian@juliangruber.com> |
| browserslist | 4.29.6 | MIT | mobile | Copyright 2014 Andrey Sitnik <andrey@sitnik.es> and other contributors |
| bser | 2.1.2 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and its affiliates. |
| bson | 7.3.4 | Apache-2.0 | backend | (c) You must retain, in the Source form of any Derivative Works |
| bson | 7.4.0 | Apache-2.0 | deploy/cloudflare | see the package LICENSE file |
| buffer | 6.0.3 | MIT | frontend | Copyright (c) Feross Aboukhadijeh, and other contributors. |
| buffer-equal-constant-time | 1.0.1 | BSD-3-Clause | backend | Copyright (c) 2013, GoInstant Inc., a salesforce.com company |
| buffer-from | 1.1.2 | MIT | mobile | Copyright (c) 2016, 2018 Linus Unnebäck |
| bull | 4.16.5 | MIT | backend | Author: OptimalBits |
| bytes | 3.1.2 | MIT | backend, mobile | Copyright (c) 2012-2014 TJ Holowaychuk <tj@vision-media.ca> |
| call-bind-apply-helpers | 1.0.2 | MIT | backend, frontend, mobile | Copyright (c) 2024 Jordan Harband |
| call-bound | 1.0.4 | MIT | backend | Copyright (c) 2024 Jordan Harband |
| callsites | 3.1.0 | MIT | frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| camelcase | 6.3.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| camera-controls | 2.10.1 | MIT | frontend | Copyright (c) 2017 @yomotsu |
| caniuse-lite | 1.0.30001830 | CC-BY-4.0 | mobile | Author: Ben Briggs |
| chalk | 4.1.2 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| chalk | 2.4.2 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| ci-info | 3.9.0 | MIT | mobile | Copyright (c) 2016 Thomas Watson Steen |
| cli-cursor | 2.1.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| cli-spinners | 2.9.2 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| cliui | 8.0.1 | ISC | mobile | Copyright (c) 2015, Contributors |
| clone | 1.0.4 | MIT | mobile | Copyright © 2011-2015 Paul Vorbach <paul@vorba.ch> |
| clsx | 2.1.1 | MIT | frontend | Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com) |
| cluster-key-slot | 1.1.2 | Apache-2.0 | backend | Copyright (c) 2018 Mike Diarmid (Salakar) <mike.diarmid@gmail.com> |
| cluster-key-slot | 1.1.1 | Apache-2.0 | backend | Copyright (c) 2018 Mike Diarmid (Salakar) <mike.diarmid@gmail.com> |
| color | 5.0.3 | MIT | backend | Copyright (c) 2012 Heather Arthur |
| color | 4.2.3 | MIT | mobile | Copyright (c) 2012 Heather Arthur |
| color-convert | 3.1.3 | MIT | backend | Copyright (c) 2011-2016 Heather Arthur <fayearthur@gmail.com>. |
| color-convert | 2.0.1 | MIT | mobile | Copyright (c) 2011-2016 Heather Arthur <fayearthur@gmail.com> |
| color-convert | 1.9.3 | MIT | mobile | Copyright (c) 2011-2016 Heather Arthur <fayearthur@gmail.com> |
| color-name | 2.1.1 | MIT | backend | Copyright (c) 2015 Dmitry Ivanov |
| color-name | 1.1.4 | MIT | mobile | Copyright (c) 2015 Dmitry Ivanov |
| color-name | 1.1.3 | MIT | mobile | Copyright (c) 2015 Dmitry Ivanov |
| color-string | 2.1.4 | MIT | backend | Copyright (c) 2011 Heather Arthur <fayearthur@gmail.com> |
| color-string | 1.9.1 | MIT | mobile | Copyright (c) 2011 Heather Arthur <fayearthur@gmail.com> |
| combined-stream | 1.0.8 | MIT | backend, frontend, mobile | Copyright (c) 2011 Debuggable Limited <felix@debuggable.com> |
| commander | 12.1.0 | MIT | mobile | Copyright (c) 2011 TJ Holowaychuk <tj@vision-media.ca> |
| commander | 7.2.0 | MIT | mobile | Copyright (c) 2011 TJ Holowaychuk <tj@vision-media.ca> |
| commander | 2.20.3 | MIT | mobile | Copyright (c) 2011 TJ Holowaychuk <tj@vision-media.ca> |
| compressible | 2.0.18 | MIT | backend, mobile | Copyright (c) 2013 Jonathan Ong <me@jongleberry.com> |
| compression | 1.8.2 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| connect | 3.7.0 | MIT | mobile | Copyright (c) 2010 Sencha Inc. |
| content-disposition | 2.0.1 | MIT | backend | Copyright (c) 2014-2017 Douglas Christopher Wilson |
| content-disposition | 0.5.4 | MIT | backend | Copyright (c) 2014-2017 Douglas Christopher Wilson |
| content-type | 2.1.0 | MIT | backend, mobile | Copyright (c) 2015 Douglas Christopher Wilson |
| content-type | 1.0.5 | MIT | backend | Copyright (c) 2015 Douglas Christopher Wilson |
| convert-source-map | 1.9.0 | MIT | frontend | Copyright 2013 Thorsten Lorenz. |
| convert-source-map | 2.0.0 | MIT | mobile | Copyright 2013 Thorsten Lorenz. |
| cookie | 0.7.2 | MIT | backend | Copyright (c) 2012-2014 Roman Shtylman <shtylman@gmail.com> |
| cookie | 1.1.1 | MIT | frontend, backend/website-template | Copyright (c) 2012-2014 Roman Shtylman <shtylman@gmail.com> |
| cookie-signature | 1.2.2 | MIT | backend | Copyright (c) 2012–2024 LearnBoost <tj@learnboost.com> and other contributors; |
| cookie-signature | 1.0.7 | MIT | backend | Author: TJ Holowaychuk <tj@learnboost.com> |
| core-js-compat | 3.51.0 | MIT | mobile | Copyright (c) 2013–2025 Denis Pushkarev (zloirock.ru) |
| cors | 2.8.6 | MIT | backend | Copyright (c) 2013 Troy Goode <troygoode@gmail.com> |
| cosmiconfig | 7.1.0 | MIT | frontend | Copyright (c) 2015 David Clark |
| cron-parser | 4.9.0 | MIT | backend | Copyright (c) 2014-2016 Harri Siirak |
| cross-env | 7.0.3 | MIT | frontend | Copyright (c) 2017 Kent C. Dodds |
| cross-spawn | 7.1.2 | MIT | backend, frontend, mobile | Copyright (c) 2018 Made With MOXY Lda <hello@moxy.studio> |
| cssjanus | 2.3.1 | Apache-2.0 | frontend | (c) You must retain, in the Source form of any Derivative Works |
| csstype | 3.2.3 | MIT | frontend | Copyright (c) 2017-2018 Fredrik Nicol |
| csstype | 3.2.4 | MIT | mobile, backend/website-template | Copyright (c) 2017-2018 Fredrik Nicol |
| debug | 2.6.9 | MIT | backend, mobile | Copyright (c) 2014 TJ Holowaychuk <tj@vision-media.ca> |
| debug | 4.4.3 | MIT | backend, frontend, mobile | Copyright (c) 2014-2017 TJ Holowaychuk <tj@vision-media.ca> |
| debug | 3.2.7 | MIT | mobile | Copyright (c) 2014 TJ Holowaychuk <tj@vision-media.ca> |
| defaults | 1.0.4 | MIT | mobile | Copyright (c) 2022 Sindre Sorhus |
| define-lazy-prop | 2.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| delayed-stream | 1.0.0 | MIT | backend, frontend, mobile | Copyright (c) 2011 Debuggable Limited <felix@debuggable.com> |
| denque | 2.1.0 | Apache-2.0 | backend | (c) You must retain, in the Source form of any Derivative Works |
| depd | 2.0.0 | MIT | backend, mobile | Copyright (c) 2014-2018 Douglas Christopher Wilson |
| destroy | 1.2.0 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong me@jongleberry.com |
| detect-gpu | 5.0.70 | MIT | frontend | Copyright (c) 2020 Tim van Scherpenzeel |
| detect-libc | 2.1.2 | Apache-2.0 | backend, mobile | see the package LICENSE file |
| dnssd-advertise | 1.1.6 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| dom-helpers | 5.2.1 | MIT | frontend | Copyright (c) 2015 Jason Quense |
| dotenv | 16.6.1 | BSD-2-Clause | backend | Copyright (c) 2015, Scott Motte |
| draco3d | 1.5.9 | Apache-2.0 | frontend | Author: Google Draco Team |
| dunder-proto | 1.0.1 | MIT | backend, frontend, mobile | Copyright (c) 2024 ECMAScript Shims |
| ecdsa-sig-formatter | 1.0.11 | Apache-2.0 | backend | (c) You must retain, in the Source form of any Derivative Works |
| ee-first | 1.1.1 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong me@jongleberry.com |
| electron-to-chromium | 1.5.501 | ISC | mobile | Copyright 2018 Kilian Valkhof |
| emoji-regex | 8.0.0 | MIT | mobile | Author: Mathias Bynens |
| enabled | 2.0.0 | MIT | backend | Copyright (c) 2015 Arnout Kazemier, Martijn Swaagman, the Contributors. |
| encodeurl | 2.0.0 | MIT | backend | Copyright (c) 2016 Douglas Christopher Wilson |
| encodeurl | 1.0.4 | MIT | mobile | Copyright (c) 2016 Douglas Christopher Wilson |
| encodeurl | 2.0.3 | MIT | mobile | Copyright (c) 2016 Douglas Christopher Wilson |
| error-ex | 1.3.4 | MIT | frontend | Copyright (c) 2015 JD Ballard |
| error-stack-parser | 2.1.4 | MIT | mobile | Copyright (c) 2017 Eric Wendelin and other contributors |
| es-define-property | 1.0.1 | MIT | backend, frontend, mobile | Copyright (c) 2024 Jordan Harband |
| es-errors | 1.3.0 | MIT | backend, frontend, mobile | Copyright (c) 2024 Jordan Harband |
| es-object-atoms | 1.1.2 | MIT | backend, frontend, mobile | Copyright (c) 2024 Jordan Harband |
| es-set-tostringtag | 2.1.0 | MIT | backend, frontend, mobile | Copyright (c) 2022 ECMAScript Shims |
| escalade | 3.2.0 | MIT | mobile | Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com) |
| escape-html | 1.0.3 | MIT | backend, mobile | Copyright (c) 2012-2013 TJ Holowaychuk |
| escape-string-regexp | 4.0.0 | MIT | frontend, mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| escape-string-regexp | 1.0.5 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| etag | 1.8.1 | MIT | backend, mobile | Copyright (c) 2014-2016 Douglas Christopher Wilson |
| eventemitter3 | 5.0.4 | MIT | frontend | Copyright (c) 2014 Arnout Kazemier |
| eventsource | 3.0.7 | MIT | backend | Copyright (c) EventSource GitHub organisation |
| eventsource-parser | 3.1.1 | MIT | backend | Copyright (c) 2026 Espen Hovlandsdal <espen@hovlandsdal.com> |
| expo | 58.1.1 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-asset | 58.0.21 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-audio | 58.0.12 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-blur | 58.0.7 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-constants | 58.0.16 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-file-system | 58.0.16 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-font | 58.0.12 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-keep-awake | 58.0.4 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-modules-autolinking | 58.1.0 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-modules-cli | 0.5.0 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-modules-core | 58.2.1 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-modules-jsi | 58.0.24 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-modules-macros | 0.33.0 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-secure-store | 58.0.4 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-server | 58.1.1 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-speech | 58.0.4 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-splash-screen | 58.0.15 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-status-bar | 58.0.5 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-system-ui | 58.0.7 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| expo-video | 58.0.14 | MIT | mobile | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| exponential-backoff | 3.1.3 | Apache-2.0 | mobile | (c) You must retain, in the Source form of any Derivative Works |
| express | 5.3.0 | MIT | backend | Copyright (c) 2009-2014 TJ Holowaychuk <tj@vision-media.ca> |
| express | 4.22.3 | MIT | backend | Copyright (c) 2009-2014 TJ Holowaychuk <tj@vision-media.ca> |
| express-rate-limit | 8.7.6 | MIT | backend | Copyright 2023 Nathan Friedly, Vedant K |
| express-rate-limit | 7.5.1 | MIT | backend | Copyright 2023 Nathan Friedly, Vedant K |
| fast-deep-equal | 3.1.3 | MIT | backend, mobile | Copyright (c) 2017 Evgeny Poberezkin |
| fast-uri | 3.1.9 | BSD-3-Clause | backend | Copyright (c) 2011-2021, Gary Court until https://github.com/garycourt/uri-js/commit/a1acf730b4bba3f1097c9f52e7d9d3aba8cdcaae |
| fb-dotslash | 0.5.8 | (MIT OR Apache-2.0) | mobile | see the package LICENSE file |
| fb-watchman | 2.0.4 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and its affiliates. |
| fdir | 6.5.0 | MIT | mobile | Copyright 2023 Abdullah Atta |
| fecha | 4.2.3 | MIT | backend | Copyright (c) 2015 Taylor Hakes |
| fetch-event-stream | 0.1.6 | MIT | frontend | Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com) |
| fetch-nodeshim | 0.4.11 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| fflate | 0.8.3 | MIT | frontend | Copyright (c) 2026 Arjun Barrett |
| fflate | 0.6.11 | MIT | frontend | Copyright (c) 2020 Arjun Barrett |
| finalhandler | 2.1.1 | MIT | backend | Copyright (c) 2014-2022 Douglas Christopher Wilson <doug@somethingdoug.com> |
| finalhandler | 1.3.2 | MIT | backend | Copyright (c) 2014-2022 Douglas Christopher Wilson <doug@somethingdoug.com> |
| finalhandler | 1.1.2 | MIT | mobile | Copyright (c) 2014-2017 Douglas Christopher Wilson <doug@somethingdoug.com> |
| find-root | 1.1.0 | MIT | frontend | Copyright © 2017 jsdnxx |
| flow-enums-runtime | 0.0.6 | MIT | mobile | Copyright (c) Facebook, Inc. and its affiliates. |
| flow-estree | 0.327.0 | MIT | mobile | Author: Flow Team |
| flow-estree | 0.336.0 | MIT | mobile | Author: Flow Team |
| flow-estree | 0.340.0 | MIT | mobile | Author: Flow Team |
| flow-parser | 0.327.0 | MIT | mobile | Author: Flow Team |
| flow-parser | 0.336.0 | MIT | mobile | Author: Flow Team |
| flow-parser | 0.340.0 | MIT | mobile | Author: Flow Team |
| fn.name | 1.1.0 | MIT | backend | Copyright (c) 2015 Arnout Kazemier, Martijn Swaagman, the Contributors. |
| follow-redirects | 1.16.3 | MIT | backend, frontend, mobile | Copyright 2014–present Olivier Lalonde <olalonde@gmail.com>, James Talmage <james@talmage.io>, Ruben Verborgh |
| form-data | 4.0.6 | MIT | backend, frontend, mobile | Copyright (c) 2012 Felix Geisendörfer (felix@debuggable.com) and contributors |
| forwarded | 0.2.0 | MIT | backend | Copyright (c) 2014-2017 Douglas Christopher Wilson |
| fresh | 2.0.0 | MIT | backend | Copyright (c) 2012 TJ Holowaychuk <tj@vision-media.ca> |
| fresh | 0.5.2 | MIT | backend, mobile | Copyright (c) 2012 TJ Holowaychuk <tj@vision-media.ca> |
| function-bind | 1.1.2 | MIT | backend, frontend, mobile | Copyright (c) 2013 Raynos. |
| generic-pool | 3.9.0 | MIT | backend | Author: James Cooper |
| gensync | 1.0.0-beta.2 | MIT | mobile | Copyright 2018 Logan Smyth <loganfsmyth@gmail.com> |
| get-caller-file | 2.0.5 | ISC | mobile | Copyright 2018 Stefan Penner |
| get-intrinsic | 1.3.0 | MIT | backend, frontend, mobile | Copyright (c) 2020 Jordan Harband |
| get-port | 5.1.1 | MIT | backend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| get-proto | 1.0.1 | MIT | backend, frontend, mobile | Copyright (c) 2025 Jordan Harband |
| glsl-noise | 0.0.0 | MIT | frontend | Author: Ian McEwan, Ashima Arts, Stefan Gustavson |
| gopd | 1.2.0 | MIT | backend, frontend, mobile | Copyright (c) 2022 Jordan Harband |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 | mobile | see the package LICENSE file |
| has-flag | 4.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| has-flag | 3.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| has-symbols | 1.1.0 | MIT | backend, frontend, mobile | Copyright (c) 2016 Jordan Harband |
| has-tostringtag | 1.0.2 | MIT | backend, frontend, mobile | Copyright (c) 2021 Inspect JS |
| hasown | 2.0.4 | MIT | backend, frontend, mobile | Copyright (c) Jordan Harband and contributors |
| helmet | 7.2.0 | MIT | backend | Copyright (c) 2012-2024 Evan Hahn, Adam Baldwin |
| hermes-compiler | 260318099.0.5 | MIT | mobile | see the package LICENSE file |
| hermes-estree | 0.36.1 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| hermes-parser | 0.36.1 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| hls.js | 1.7.3 | Apache-2.0 | frontend | Copyright (c) 2017 Dailymotion (http://www.dailymotion.com) |
| hoist-non-react-statics | 3.3.2 | BSD-3-Clause | frontend | Copyright (c) 2015, Yahoo! Inc. All rights reserved. |
| hono | 4.13.27 | MIT | backend | Copyright (c) 2021 - present, Yusuke Wada and Hono contributors |
| hosted-git-info | 7.0.2 | ISC | mobile | Copyright (c) 2015, Rebecca Turner |
| html-parse-stringify | 3.1.0 | MIT | frontend | Copyright (c) 2025 Henrik Joreteg <henrik@joreteg.com> |
| html-parse-stringify | 4.0.1 | MIT | mobile | Copyright (c) 2025 Henrik Joreteg <henrik@joreteg.com> |
| http-errors | 2.0.1 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong me@jongleberry.com |
| https-proxy-agent | 5.0.1 | MIT | backend, frontend, mobile | Author: Nathan Rajlich <nathan@tootallnate.net> (http://n8.io/) |
| https-proxy-agent | 7.0.6 | MIT | mobile | Copyright (c) 2013 Nathan Rajlich <nathan@tootallnate.net> |
| i18next | 27.2.6 | MIT | frontend | Copyright (c) 2011-present i18next |
| i18next | 27.2.11 | MIT | mobile | Copyright (c) 2011-present i18next |
| iconv-lite | 0.7.3 | MIT | backend | Copyright (c) 2011 Alexander Shtuchkin |
| iconv-lite | 0.4.24 | MIT | backend | Copyright (c) 2011 Alexander Shtuchkin |
| ieee754 | 1.2.1 | BSD-3-Clause | frontend | Copyright 2008 Fair Oaks Labs, Inc. |
| ignore | 5.3.2 | MIT | mobile | Author: kael |
| immediate | 3.0.6 | MIT | frontend | Copyright (c) 2012 Barnesandnoble.com, llc, Donavon West, Domenic Denicola, Brian Cavalier |
| immer | 9.0.21 | MIT | frontend | Copyright (c) 2017 Michel Weststrate |
| import-fresh | 3.3.1 | MIT | frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| inherits | 2.0.4 | ISC | backend, mobile | Copyright (c) Isaac Z. Schlueter |
| invariant | 2.2.4 | MIT | mobile | Copyright (c) 2013-present, Facebook, Inc. |
| ioredis | 5.11.1 | MIT | backend | Copyright (c) 2015-2022 Zihua Li |
| ip-address | 10.7.7 | MIT | backend | Author: Beau Gunderson <beau@beaugunderson.com> (https://beaugunderson.com/) |
| ipaddr.js | 1.9.1 | MIT | backend | Author: whitequark <whitequark@whitequark.org> |
| is-arrayish | 0.2.1 | MIT | frontend | Copyright (c) 2015 JD Ballard |
| is-arrayish | 0.3.4 | MIT | mobile | Copyright (c) 2015 JD Ballard |
| is-core-module | 2.17.0 | MIT | frontend | Copyright (c) 2014 Dave Justice |
| is-core-module | 2.18.0 | MIT | mobile | Copyright (c) 2014 Dave Justice |
| is-docker | 2.2.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| is-fullwidth-code-point | 3.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| is-plain-obj | 2.1.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| is-promise | 4.0.0 | MIT | backend | Copyright (c) 2014 Forbes Lindesay |
| is-promise | 2.2.2 | MIT | frontend | Copyright (c) 2014 Forbes Lindesay |
| is-stream | 2.0.1 | MIT | backend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| is-wsl | 2.2.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| isexe | 2.0.0 | ISC | backend, frontend, mobile | Copyright (c) Isaac Z. Schlueter and Contributors |
| its-fine | 1.2.5 | MIT | frontend | Copyright (c) 2022 Poimandres |
| jest-get-type | 29.6.3 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| jest-util | 29.7.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| jest-validate | 29.7.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| jest-worker | 29.7.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| jimp-compact | 0.16.1 | MIT | mobile | see the package LICENSE file |
| jose | 6.3.1 | MIT | backend | Copyright (c) 2018 Filip Skokan |
| js-tokens | 4.0.0 | MIT | frontend, mobile, backend/website-template | Copyright (c) 2014, 2015, 2016, 2017, 2018 Simon Lydell |
| js-yaml | 4.3.3 | MIT | mobile | Author: Vladimir Zapparov <dervus.grim@gmail.com> |
| jsc-safe-url | 0.2.4 | 0BSD | mobile | Author: Rob Hogan <npm@rhogan.net> |
| jsesc | 3.1.0 | MIT | frontend, mobile | Author: Mathias Bynens |
| json-parse-even-better-errors | 2.3.1 | MIT | frontend | Copyright 2017 Kat Marchán |
| json-schema-traverse | 1.0.0 | MIT | backend | Copyright (c) 2017 Evgeny Poberezkin |
| json-schema-typed | 8.0.2 | BSD-2-Clause | backend | Author: Remy Rylan |
| json5 | 2.2.3 | MIT | mobile | Copyright (c) 2012-2018 Aseem Kishore, and [others]. |
| jsonwebtoken | 9.0.3 | MIT | backend | Copyright (c) 2015 Auth0, Inc. <support@auth0.com> (http://auth0.com) |
| jwa | 2.0.1 | MIT | backend | Copyright (c) 2013 Brian J. Brennan |
| jws | 4.0.1 | MIT | backend | Copyright (c) 2013 Brian J. Brennan |
| kareem | 3.4.1 | Apache-2.0 | backend | (c) You must retain, in the Source form of any Derivative Works |
| kleur | 3.0.3 | MIT | mobile | Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com) |
| kuler | 2.0.0 | MIT | backend | Copyright 2014 Arnout Kazemier |
| lan-network | 0.2.1 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| leven | 3.1.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| lie | 3.3.0 | MIT | frontend | see the package LICENSE file |
| lightningcss | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-android-arm64 | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-darwin-arm64 | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-darwin-x64 | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-freebsd-x64 | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-linux-arm-gnueabihf | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-linux-arm64-gnu | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-linux-arm64-musl | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-linux-x64-musl | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-win32-arm64-msvc | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lightningcss-win32-x64-msvc | 1.33.0 | MPL-2.0 | mobile | see the package LICENSE file |
| lines-and-columns | 1.2.4 | MIT | frontend | Copyright (c) 2015 Brian Donovan |
| lodash | 4.18.1 | MIT | backend | Copyright OpenJS Foundation and other contributors <https://openjsf.org/> |
| lodash.debounce | 4.0.8 | MIT | mobile | Author: John-David Dalton <john.david.dalton@gmail.com> (http://allyoucanleet.com/) |
| lodash.includes | 4.3.0 | MIT | backend | Author: John-David Dalton <john.david.dalton@gmail.com> (http://allyoucanleet.com/) |
| lodash.isboolean | 3.0.3 | MIT | backend | Copyright 2012-2016 The Dojo Foundation <http://dojofoundation.org/> |
| lodash.isinteger | 4.0.4 | MIT | backend | Author: John-David Dalton <john.david.dalton@gmail.com> (http://allyoucanleet.com/) |
| lodash.isnumber | 3.0.3 | MIT | backend | Copyright 2012-2016 The Dojo Foundation <http://dojofoundation.org/> |
| lodash.isplainobject | 4.0.6 | MIT | backend | Author: John-David Dalton <john.david.dalton@gmail.com> (http://allyoucanleet.com/) |
| lodash.isstring | 4.0.1 | MIT | backend | Copyright 2012-2016 The Dojo Foundation <http://dojofoundation.org/> |
| lodash.once | 4.1.1 | MIT | backend | Author: John-David Dalton <john.david.dalton@gmail.com> (http://allyoucanleet.com/) |
| lodash.throttle | 4.1.1 | MIT | mobile | Author: John-David Dalton <john.david.dalton@gmail.com> (http://allyoucanleet.com/) |
| log-symbols | 2.2.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| logform | 2.7.0 | MIT | backend | Copyright (c) 2017 Charlie Robbins & the Contributors. |
| loose-envify | 1.4.0 | MIT | frontend, mobile, backend/website-template | Copyright (c) 2015 Andres Suarez <zertosh@gmail.com> |
| lru-cache | 10.4.3 | ISC | mobile | Copyright (c) 2010-2023 Isaac Z. Schlueter and Contributors |
| lru-cache | 5.1.1 | ISC | mobile | Copyright (c) Isaac Z. Schlueter and Contributors |
| luxon | 3.7.2 | MIT | backend | Copyright 2019 JS Foundation and other contributors |
| maath | 0.6.0 | MIT | frontend | see the package LICENSE file |
| maath | 0.10.8 | MIT | frontend | see the package LICENSE file |
| math-intrinsics | 1.1.0 | MIT | backend, frontend, mobile | Copyright (c) 2024 ECMAScript Shims |
| media-typer | 1.1.1 | MIT | backend | Copyright (c) 2014-2017 Douglas Christopher Wilson |
| media-typer | 0.3.0 | MIT | backend | Copyright (c) 2014 Douglas Christopher Wilson |
| memoize-one | 5.2.1 | MIT | mobile | Copyright (c) 2019 Alexander Reardon |
| memory-pager | 1.5.0 | MIT | backend, deploy/cloudflare | Copyright (c) 2017 Mathias Buus |
| merge-descriptors | 2.0.0 | MIT | backend | Copyright (c) Jonathan Ong <me@jongleberry.com> |
| merge-descriptors | 1.0.3 | MIT | backend | Copyright (c) 2013 Jonathan Ong <me@jongleberry.com> |
| merge-options | 3.0.4 | MIT | mobile | Copyright (c) Michael Mayer <michael@schnittstabil.de> |
| merge-stream | 2.0.0 | MIT | mobile | Copyright (c) Stephen Sugden <me@stephensugden.com> (stephensugden.com) |
| meshline | 3.3.1 | MIT | frontend | Copyright (c) 2016 Jaume Sanchez |
| meshoptimizer | 0.18.1 | MIT | frontend | Copyright (c) 2016-2022 Arseny Kapoulkine |
| methods | 1.1.2 | MIT | backend | Copyright (c) 2013-2014 TJ Holowaychuk <tj@vision-media.ca> |
| metro | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-babel-transformer | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-babel-transformer | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-cache | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-cache | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-cache-key | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-cache-key | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-config | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-config | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-core | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-core | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-file-map | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-file-map | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-minify-terser | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-minify-terser | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-resolver | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-resolver | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-runtime | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-runtime | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-source-map | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-source-map | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-symbolicate | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-symbolicate | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-transform-plugins | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-transform-plugins | 0.88.1 | MIT | mobile | see the package LICENSE file |
| metro-transform-worker | 0.87.3 | MIT | mobile | see the package LICENSE file |
| metro-transform-worker | 0.88.1 | MIT | mobile | see the package LICENSE file |
| mime | 1.6.0 | MIT | backend, mobile | Copyright (c) 2010 Benjamin Thomas, Robert Kieffer |
| mime-db | 1.54.0 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| mime-db | 1.52.0 | MIT | backend, frontend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| mime-types | 3.0.2 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| mime-types | 2.1.35 | MIT | backend, frontend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| mimic-fn | 1.2.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| minimatch | 10.2.6 | BlueOak-1.0.0 | mobile | Author: Isaac Z. Schlueter <i@izs.me> (http://blog.izs.me) |
| mongodb | 7.9.1 | Apache-2.0 | backend | (c) You must retain, in the Source form of any Derivative Works |
| mongodb | 7.10.1 | Apache-2.0 | deploy/cloudflare | see the package LICENSE file |
| mongodb-connection-string-url | 7.0.3 | Apache-2.0 | backend, deploy/cloudflare | (c) You must retain, in the Source form of any Derivative Works |
| mongoose | 9.13.4 | MIT | backend | Copyright (c) 2010-2013 LearnBoost <dev@learnboost.com> |
| morgan | 1.12.1 | MIT | backend | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| mpath | 0.9.0 | MIT | backend | Copyright (c) 2012 [Aaron Heckmann](aaron.heckmann+github@gmail.com) |
| mquery | 6.0.1 | MIT | backend | Copyright (c) 2012 [Aaron Heckmann](aaron.heckmann+github@gmail.com) |
| ms | 2.0.0 | MIT | backend, mobile | Copyright (c) 2016 Zeit, Inc. |
| ms | 2.1.3 | MIT | backend, frontend, mobile | Copyright (c) 2020 Vercel, Inc. |
| msgpackr | 1.12.1 | MIT | backend | Copyright (c) 2020 Kris Zyp |
| msgpackr-extract | 3.0.4 | MIT | backend | see the package LICENSE file |
| multitars | 1.0.3 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| n8ao | 1.10.3 | ISC | frontend | see the package LICENSE file |
| nanoid | 3.3.20 | MIT | mobile | Copyright 2017 Andrey Sitnik <andrey@sitnik.ru> |
| negotiator | 1.1.0 | MIT | backend, mobile | Copyright (c) 2012-2014 Federico Romero |
| negotiator | 0.6.3 | MIT | backend, mobile | Copyright (c) 2012-2014 Federico Romero |
| negotiator | 0.6.4 | MIT | backend, mobile | Copyright (c) 2012-2014 Federico Romero |
| node-forge | 1.4.4 | (BSD-3-Clause OR GPL-2.0) | mobile | Copyright (c) 2010, Digital Bazaar, Inc. |
| node-gyp-build-optional-packages | 5.2.2 | MIT | backend | see the package LICENSE file |
| node-int64 | 0.4.0 | MIT | mobile | Copyright (c) 2014 Robert Kieffer |
| node-releases | 2.0.67 | MIT | mobile | Copyright (c) 2017 Sergey Rubanov (https://github.com/chicoxyzzy) |
| noxcturnal | 0.2.2 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| npm-package-arg | 11.0.3 | ISC | mobile | Author: GitHub Inc. |
| nullthrows | 1.1.1 | MIT | mobile | Copyright (c) 2016 Andres Suarez |
| ob1 | 0.87.3 | MIT | mobile | see the package LICENSE file |
| ob1 | 0.88.1 | MIT | mobile | see the package LICENSE file |
| object-assign | 4.1.1 | MIT | backend, frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| object-inspect | 1.13.4 | MIT | backend | Copyright (c) 2013 James Halliday |
| on-finished | 2.4.1 | MIT | backend | Copyright (c) 2013 Jonathan Ong <me@jongleberry.com> |
| on-finished | 2.3.0 | MIT | mobile | Copyright (c) 2013 Jonathan Ong <me@jongleberry.com> |
| on-finished | 2.4.2 | MIT | mobile | Copyright (c) 2013 Jonathan Ong <me@jongleberry.com> |
| on-headers | 1.1.0 | MIT | backend, mobile | Copyright (c) 2014 Douglas Christopher Wilson |
| once | 1.4.0 | ISC | backend | Copyright (c) Isaac Z. Schlueter and Contributors |
| one-time | 1.0.0 | MIT | backend | Copyright (c) 2015 Unshift.io, Arnout Kazemier,  the Contributors. |
| onetime | 2.0.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| open | 8.4.2 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| ora | 3.4.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| parent-module | 1.0.1 | MIT | frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| parse-json | 5.2.0 | MIT | frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| parse-png | 2.1.0 | MIT | mobile | Copyright (c) Kevin Mårtensson <kevinmartensson@gmail.com> (github.com/kevva) |
| parseurl | 1.3.3 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| path-key | 3.1.1 | MIT | backend, frontend, mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| path-parse | 1.0.7 | MIT | frontend, mobile | Copyright (c) 2015 Javier Blanco |
| path-to-regexp | 0.1.13 | MIT | backend | Copyright (c) 2014 Blake Embrey (hello@blakeembrey.com) |
| path-to-regexp | 8.4.2 | MIT | backend | Copyright (c) 2014 Blake Embrey (hello@blakeembrey.com) |
| path-type | 4.0.0 | MIT | frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| phaser | 4.2.1 | MIT | frontend | Copyright (c) 2026 Richard Davey, Phaser Studio Inc. |
| picocolors | 1.1.1 | ISC | frontend, mobile | Copyright (c) 2021-2024 Oleksii Raspopov, Kostiantyn Denysov, Anton Verinov |
| picomatch | 4.0.7 | MIT | mobile | Copyright (c) 2017-present, Jon Schlinkert. |
| picomatch | 2.3.2 | MIT | mobile | Copyright (c) 2017-present, Jon Schlinkert. |
| pkce-challenge | 5.0.2 | MIT | backend | Copyright (c) 2019 |
| plist | 3.1.1 | MIT | mobile | Copyright (c) 2010-2017 Nathan Rajlich <nathan@tootallnate.net> |
| pngjs | 3.4.0 | MIT | mobile | see the package LICENSE file |
| postcss | 8.5.34 | MIT | mobile | Copyright 2013 Andrey Sitnik <andrey@sitnik.es> |
| postprocessing | 6.39.6 | Zlib | frontend | Copyright © 2015 Raoul van Rüschen |
| potpack | 1.0.2 | ISC | frontend | Copyright (c) 2018, Mapbox |
| pretty-format | 29.7.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| proc-log | 4.2.0 | ISC | mobile | Copyright (c) GitHub, Inc. |
| progress | 2.0.3 | MIT | mobile | Copyright (c) 2017 TJ Holowaychuk <tj@vision-media.ca> |
| promise | 8.3.0 | MIT | mobile | Copyright (c) 2014 Forbes Lindesay |
| promise-worker-transferable | 1.0.4 | Apache-2.0 | frontend | (c) You must retain, in the Source form of any Derivative Works |
| prompts | 2.4.2 | MIT | mobile | Copyright (c) 2018 Terkel Gjervig Nielsen |
| prop-types | 15.8.1 | MIT | frontend | Copyright (c) 2013-present, Facebook, Inc. |
| proxy-addr | 2.0.8 | MIT | backend | Copyright (c) 2014-2016 Douglas Christopher Wilson |
| proxy-from-env | 2.1.0 | MIT | frontend | COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER |
| punycode | 2.3.1 | MIT | backend, deploy/cloudflare | Author: Mathias Bynens |
| qs | 6.16.2 | BSD-3-Clause | backend | Copyright (c) 2014, Nathan LaFreniere and other [contributors](https://github.com/ljharb/qs/graphs/contributors) |
| range-parser | 1.2.1 | MIT | backend, mobile | Copyright (c) 2012-2014 TJ Holowaychuk <tj@vision-media.ca> |
| raw-body | 3.0.2 | MIT | backend | Copyright (c) 2013-2014 Jonathan Ong <me@jongleberry.com> |
| raw-body | 2.5.3 | MIT | backend | Copyright (c) 2013-2014 Jonathan Ong <me@jongleberry.com> |
| react | 18.3.1 | MIT | frontend, backend/website-template | Copyright (c) Facebook, Inc. and its affiliates. |
| react | 19.3.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-composer | 5.0.3 | MIT | frontend | Copyright (c) 2018 James, please |
| react-devtools-core | 6.1.5 | MIT | mobile | see the package LICENSE file |
| react-dom | 18.3.1 | MIT | frontend, backend/website-template | Copyright (c) Facebook, Inc. and its affiliates. |
| react-freeze | 1.0.4 | MIT | mobile | Copyright (c) 2021 Software Mansion |
| react-i18next | 13.5.0 | MIT | frontend | Copyright (c) 2023 i18next |
| react-i18next | 18.0.3 | MIT | mobile | Copyright (c) 2015-present i18next |
| react-is | 16.13.1 | MIT | frontend | Copyright (c) Facebook, Inc. and its affiliates. |
| react-is | 19.3.0 | MIT | frontend | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-is | 18.3.1 | MIT | frontend, mobile | Copyright (c) Facebook, Inc. and its affiliates. |
| react-is | 19.3.1 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-native | 0.88.1 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| react-native-safe-area-context | 5.11.1 | MIT | mobile | Copyright (c) 2019 Th3rd Wave |
| react-native-screens | 4.30.1 | MIT | mobile | Copyright (c) 2018 Software Mansion <swmansion.com> |
| react-reconciler | 0.27.0 | MIT | frontend | Copyright (c) Facebook, Inc. and its affiliates. |
| react-redux | 8.1.3 | MIT | frontend | Copyright (c) 2015-present Dan Abramov |
| react-refresh | 0.14.2 | MIT | mobile | Copyright (c) Facebook, Inc. and its affiliates. |
| react-router | 7.18.7 | MIT | frontend, backend/website-template | Copyright (c) React Training LLC 2015-2019 |
| react-router-dom | 7.18.7 | MIT | frontend, backend/website-template | Copyright (c) React Training LLC 2015-2019 |
| react-transition-group | 4.4.5 | BSD-3-Clause | frontend | Copyright (c) 2018, React Community |
| react-use-measure | 2.1.7 | MIT | frontend | Copyright (c) 2019-2025 Poimandres |
| readable-stream | 3.6.2 | MIT | backend | Copyright Node.js contributors. All rights reserved. |
| redis | 4.7.1 | MIT | backend | Copyright (c) 2022-2023, Redis, inc. |
| redis-errors | 1.2.0 | MIT | backend | Copyright (c) 2017 Ruben Bridgewater |
| redis-parser | 3.0.0 | MIT | backend | Copyright (c) 2015 NodeRedis |
| redux | 4.2.1 | MIT | frontend | Copyright (c) 2015-present Dan Abramov |
| redux-thunk | 2.4.2 | MIT | frontend | Copyright (c) 2015-present Dan Abramov |
| regenerate | 1.5.0 | MIT | mobile | Author: Mathias Bynens |
| regenerate-unicode-properties | 10.3.0 | MIT | mobile | Author: Mathias Bynens |
| regenerator-runtime | 0.13.11 | MIT | mobile | Copyright (c) 2014-present, Facebook, Inc. |
| regexpu-core | 6.5.5 | MIT | mobile | Author: Mathias Bynens |
| regjsgen | 0.8.0 | MIT | mobile | Author: Benjamin Tan |
| regjsparser | 1.0.1 | BSD-2-Clause | mobile | Copyright (c) Julian Viereck and Contributors, All Rights Reserved. |
| require-directory | 2.1.1 | MIT | mobile | Copyright (c) 2011 Troy Goode <troygoode@gmail.com> |
| require-from-string | 2.0.2 | MIT | backend, frontend | Copyright (c) Vsevolod Strukchinsky <floatdrop@gmail.com> (github.com/floatdrop) |
| reselect | 4.1.8 | MIT | frontend | Copyright (c) 2015-2018 Reselect Contributors |
| resolve | 1.22.13 | MIT | frontend | Copyright (c) 2012 James Halliday |
| resolve | 1.22.14 | MIT | mobile | Copyright (c) 2012 James Halliday |
| resolve-from | 4.0.0 | MIT | frontend | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| resolve-from | 5.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| resolve-workspace-root | 2.0.1 | MIT | mobile | Copyright (c) 2024-present Cedric van Putten <me@cedric.dev> |
| restore-cursor | 2.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| router | 2.3.0 | MIT | backend | Copyright (c) 2013 Roman Shtylman |
| safe-buffer | 5.1.2 | MIT | backend | Copyright (c) Feross Aboukhadijeh |
| safe-buffer | 5.2.1 | MIT | backend, mobile | Copyright (c) Feross Aboukhadijeh |
| safe-stable-stringify | 2.5.0 | MIT | backend | Copyright (c) Ruben Bridgewater |
| safer-buffer | 2.1.2 | MIT | backend | Copyright (c) 2018 Nikita Skovoroda <chalkerx@gmail.com> |
| sandbox-cli-detector | 0.2.0 | MIT | mobile | Copyright (c) 2026 David Mokos |
| sax | 1.6.1 | BlueOak-1.0.0 | mobile | Author: Isaac Z. Schlueter <i@izs.me> (http://blog.izs.me/) |
| scheduler | 0.21.0 | MIT | frontend | Copyright (c) Facebook, Inc. and its affiliates. |
| scheduler | 0.23.2 | MIT | frontend, backend/website-template | Copyright (c) Facebook, Inc. and its affiliates. |
| scheduler | 0.28.0 | MIT | mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| semver | 7.8.6 | ISC | backend, mobile | Copyright (c) Isaac Z. Schlueter and Contributors |
| semver | 6.3.2 | ISC | mobile | Copyright (c) Isaac Z. Schlueter and Contributors |
| send | 1.2.1 | MIT | backend | Copyright (c) 2012 TJ Holowaychuk |
| send | 0.19.2 | MIT | backend, mobile | Copyright (c) 2012 TJ Holowaychuk |
| serialize-error | 2.1.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| serve-static | 2.2.1 | MIT | backend | Copyright (c) 2010 Sencha Inc. |
| serve-static | 1.16.3 | MIT | backend, mobile | Copyright (c) 2010 Sencha Inc. |
| set-cookie-parser | 2.7.3 | MIT | frontend, backend/website-template | Copyright (c) 2015 Nathan Friedly <nathan@nfriedly.com> (http://nfriedly.com/) |
| setprototypeof | 1.2.0 | ISC | backend, mobile | Copyright (c) 2015, Wes Todd |
| sf-symbols-typescript | 2.2.0 | MIT | mobile | Copyright (c) 2023 Fernando Rojo |
| shebang-command | 2.0.0 | MIT | backend, frontend, mobile | Copyright (c) Kevin Mårtensson <kevinmartensson@gmail.com> (github.com/kevva) |
| shebang-regex | 3.0.0 | MIT | backend, frontend, mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| shell-quote | 1.12.0 | MIT | mobile | Copyright (c) 2013 James Halliday (mail@substack.net) |
| side-channel | 1.1.1 | MIT | backend | Copyright (c) 2019 Jordan Harband |
| side-channel-list | 1.0.1 | MIT | backend | Copyright (c) 2024 Jordan Harband |
| side-channel-map | 1.0.1 | MIT | backend | Copyright (c) 2024 Jordan Harband |
| side-channel-weakmap | 1.0.2 | MIT | backend | Copyright (c) 2019 Jordan Harband |
| sift | 17.1.4 | MIT | backend | Author: Craig Condon |
| signal-exit | 3.0.7 | ISC | mobile | Copyright (c) 2015, Contributors |
| simple-plist | 1.3.1 | MIT | mobile | Copyright (c) 2013 Joe Wollard |
| simple-swizzle | 0.2.4 | MIT | mobile | Copyright (c) 2015 Josh Junon |
| sisteransi | 1.0.5 | MIT | mobile | Copyright (c) 2018 Terkel Gjervig Nielsen |
| slugify | 1.6.9 | MIT | mobile | Copyright (c) Simeon Velichkov <simeonvelichkov@gmail.com> |
| source-map | 0.5.7 | BSD-3-Clause | frontend, mobile | Copyright (c) 2009-2011, Mozilla Foundation and contributors |
| source-map | 0.6.1 | BSD-3-Clause | mobile | Copyright (c) 2009-2011, Mozilla Foundation and contributors |
| source-map-js | 1.3.0 | BSD-3-Clause | mobile | Copyright (c) 2009-2011, Mozilla Foundation and contributors |
| source-map-support | 0.5.21 | MIT | mobile | Copyright (c) 2014 Evan Wallace |
| sparse-bitfield | 3.0.3 | MIT | backend, deploy/cloudflare | Copyright (c) 2016 Mathias Buus |
| stack-trace | 0.0.10 | MIT | backend | Copyright (c) 2011 Felix Geisendörfer (felix@debuggable.com) |
| stackframe | 1.3.4 | MIT | mobile | Copyright (c) 2017 Eric Wendelin and other contributors |
| stacktrace-parser | 0.1.11 | MIT | mobile | Copyright (c) 2014-2019 Georg Tavonius |
| standard-as-callback | 2.1.0 | MIT | backend | Copyright (c) 2018 Zihua Li |
| standard-navigation | 0.0.9 | MIT | mobile | Copyright (c) 2026 React Navigation Contributors |
| stats-gl | 2.4.2 | MIT | frontend | Author: Renaud ROHLINGER (https://github.com/RenaudRohlinger) |
| stats.js | 0.17.0 | MIT | frontend | Copyright (c) 2009-2016 stats.js authors |
| statuses | 2.0.2 | MIT | backend, mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| statuses | 1.5.0 | MIT | mobile | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| stream-buffers | 2.2.0 | Unlicense | mobile | Author: Sam Day <me@samcday.com.au> |
| string_decoder | 1.3.0 | MIT | backend | Copyright Node.js contributors. All rights reserved. |
| string-width | 4.2.3 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| strip-ansi | 5.2.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| strip-ansi | 6.0.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| structured-headers | 0.4.1 | MIT | mobile | Author: Evert Pot <me@evertpot.com> |
| stylis | 4.2.0 | MIT | frontend | Copyright (c) 2016-present Sultan Tarimo |
| stylis | 4.4.0 | MIT | frontend | Copyright (c) 2016-present Sultan Tarimo |
| stylis-plugin-rtl | 2.1.1 | MIT | frontend | Copyright (c) 2018-present styled-components |
| supports-color | 8.1.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| supports-color | 5.5.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| supports-color | 7.2.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| supports-hyperlinks | 2.3.0 | MIT | mobile | Copyright (c) James Talmage <james@talmage.io> (github.com/jamestalmage) |
| supports-preserve-symlinks-flag | 1.0.0 | MIT | frontend, mobile | Copyright (c) 2022 Inspect JS |
| suspend-react | 0.1.3 | MIT | frontend | Copyright (c) 2021 Paul Henschel |
| terminal-link | 2.1.1 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| terser | 5.51.4 | BSD-2-Clause | mobile | Copyright 2012-2018 (c) Mihai Bazon <mihai.bazon@gmail.com> |
| text-hex | 1.0.0 | MIT | backend | Copyright (c) 2014-2015 Arnout Kazemier <opensource@3rd-Eden.com> |
| three | 0.170.0 | MIT | frontend | Copyright © 2010-2024 three.js authors |
| three-mesh-bvh | 0.7.8 | MIT | frontend | Copyright (c) 2018 Garrett Johnson |
| three-stdlib | 2.36.1 | MIT | frontend | Copyright (c) 2021-2023 Poimandres |
| throat | 5.0.0 | MIT | mobile | Copyright (c) 2013 Forbes Lindesay |
| tinyglobby | 0.2.17 | MIT | mobile | Copyright (c) 2024 Madeline Gurriarán |
| toidentifier | 1.0.1 | MIT | backend, mobile | Copyright (c) 2016 Douglas Christopher Wilson <doug@somethingdoug.com> |
| toqr | 0.1.1 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| tr46 | 6.0.0 | MIT | backend, deploy/cloudflare | Copyright (c) Sebastian Mayr |
| triple-beam | 1.4.1 | MIT | backend | Copyright (c) 2017 winstonjs |
| troika-three-text | 0.52.5 | MIT | frontend | Copyright (c) 2019 ProtectWise |
| troika-three-utils | 0.52.5 | MIT | frontend | Copyright (c) 2019 ProtectWise |
| troika-worker-utils | 0.52.0 | MIT | frontend | Copyright (c) 2019 ProtectWise |
| tunnel-rat | 0.1.2 | MIT | frontend | Copyright (c) 2022 Poimandres |
| type-fest | 0.21.3 | (MIT OR CC0-1.0) | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https:/sindresorhus.com) |
| type-fest | 0.7.1 | (MIT OR CC0-1.0) | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com) |
| type-is | 2.1.0 | MIT | backend | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| type-is | 1.6.18 | MIT | backend | Copyright (c) 2014 Jonathan Ong <me@jongleberry.com> |
| typescript | 5.9.3 | Apache-2.0 | frontend | Author: Microsoft Corp. |
| typescript | 6.0.3 | Apache-2.0 | mobile | Author: Microsoft Corp. |
| undici-types | 8.9.0 | MIT | mobile | Copyright (c) Matteo Collina and Undici contributors |
| unicode-canonical-property-names-ecmascript | 2.0.1 | MIT | mobile | Author: Mathias Bynens |
| unicode-match-property-ecmascript | 2.0.0 | MIT | mobile | Author: Mathias Bynens |
| unicode-match-property-value-ecmascript | 2.2.1 | MIT | mobile | Author: Mathias Bynens |
| unicode-property-aliases-ecmascript | 2.2.0 | MIT | mobile | Author: Mathias Bynens |
| unpipe | 1.0.0 | MIT | backend, mobile | Copyright (c) 2015 Douglas Christopher Wilson <doug@somethingdoug.com> |
| update-browserslist-db | 1.4.0 | MIT | mobile | Copyright 2022 Andrey Sitnik <andrey@sitnik.es> and other contributors |
| use-latest-callback | 0.2.6 | MIT | mobile | Copyright (c) 2023 Satyajit Sahoo |
| use-sync-external-store | 1.7.0 | MIT | frontend, mobile | Copyright (c) Meta Platforms, Inc. and affiliates. |
| util-deprecate | 1.0.2 | MIT | backend | Copyright (c) 2014 Nathan Rajlich <nathan@tootallnate.net> |
| utility-types | 3.11.0 | MIT | frontend | Copyright (c) 2016 Piotr Witek <piotrek.witek@gmail.com> (http://piotrwitek.github.io) |
| utils-merge | 1.0.1 | MIT | backend, mobile | Copyright (c) 2013-2017 Jared Hanson |
| uuid | 8.3.2 | MIT | backend | Copyright (c) 2010-2020 Robert Kieffer and other contributors |
| validate-npm-package-name | 5.0.1 | ISC | mobile | Copyright (c) 2015, npm, Inc |
| vary | 1.1.2 | MIT | backend, mobile | Copyright (c) 2014-2017 Douglas Christopher Wilson |
| vlq | 1.0.1 | MIT | mobile | Copyright (c) 2017 [these people](https://github.com/Rich-Harris/vlq/graphs/contributors) |
| void-elements | 3.1.0 | MIT | frontend | Copyright (c) 2014 hemanth |
| warn-once | 0.1.1 | MIT | mobile | Copyright (c) 2022 Satyajit Sahoo |
| wcwidth | 1.0.1 | MIT | mobile | Author: Tim Oxley |
| webgl-constants | 1.1.1 | MIT | frontend | Copyright (c) 2019 Tim van Scherpenzeel |
| webgl-sdf-generator | 1.1.1 | MIT | frontend | Copyright (c) 2021 Jason Johnston |
| webidl-conversions | 8.0.1 | BSD-2-Clause | backend, deploy/cloudflare | Copyright (c) 2014, Domenic Denicola |
| whatwg-fetch | 3.6.20 | MIT | mobile | Copyright (c) 2014-2023 GitHub, Inc. |
| whatwg-url | 15.1.0 | MIT | backend, deploy/cloudflare | Copyright (c) Sebastian Mayr |
| whatwg-url-minimum | 0.2.0 | MIT | mobile | Copyright (c) Phil Pluckthun, |
| which | 2.0.2 | ISC | backend, frontend, mobile | Copyright (c) Isaac Z. Schlueter and Contributors |
| winston | 3.19.0 | MIT | backend | Copyright (c) 2010 Charlie Robbins |
| winston-transport | 4.9.0 | MIT | backend | Copyright (c) 2015 Charlie Robbins & the contributors. |
| wrap-ansi | 7.0.0 | MIT | mobile | Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com) |
| wrappy | 1.0.2 | ISC | backend | Copyright (c) Isaac Z. Schlueter and Contributors |
| ws | 8.23.1 | MIT | mobile | Copyright (c) 2011 Einar Otto Stangvik <einaros@gmail.com> |
| ws | 7.5.14 | MIT | mobile | Copyright (c) 2011 Einar Otto Stangvik <einaros@gmail.com> |
| xcode | 4.0.0 | Apache-2.0 | mobile | (c) You must retain, in the Source form of any Derivative Works |
| xml2js | 0.6.0 | MIT | mobile | Copyright 2010, 2011, 2012, 2013. All rights reserved. |
| xmlbuilder | 11.0.1 | MIT | mobile | Copyright (c) 2013 Ozgur Ozcitak |
| xmlbuilder | 15.1.1 | MIT | mobile | Copyright (c) 2013 Ozgur Ozcitak |
| y18n | 5.0.8 | ISC | mobile | Copyright (c) 2015, Contributors |
| yallist | 4.0.0 | ISC | backend | Copyright (c) Isaac Z. Schlueter and Contributors |
| yallist | 3.1.1 | ISC | mobile | Copyright (c) Isaac Z. Schlueter and Contributors |
| yaml | 1.10.3 | ISC | frontend | Copyright 2018 Eemeli Aro <eemeli@gmail.com> |
| yargs | 17.7.3 | MIT | mobile | Copyright 2010 James Halliday (mail@substack.net); Modified work Copyright 2014 Contributors (ben@npmjs.com) |
| yargs-parser | 21.1.1 | ISC | mobile | Copyright (c) 2016, Contributors |
| zod | 4.6.7 | MIT | backend | Copyright (c) 2025 Colin McDonnell |
| zod-to-json-schema | 3.25.2 | ISC | backend | Copyright (c) 2020, Stefan Terdell |
| zustand | 5.0.16 | MIT | frontend | Copyright (c) 2019 Paul Henschel |
| zustand | 3.7.2 | MIT | frontend | Copyright (c) 2019 Paul Henschel |
| zustand | 4.5.7 | MIT | frontend | Copyright (c) 2019 Paul Henschel |

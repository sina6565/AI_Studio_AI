# Open-source upgrade scout + MonkeyCode study — December 2026

_Checked 2026-12-22. Every licence below was read on the repo (GitHub API `license.spdx_id`, plus the LICENSE file where the API said `NOASSERTION`) or on the Hugging Face model card (`cardData.license`). Nothing from an AGPL, non-commercial or custom-restricted project was copied into SINA._

## خلاصهٔ فارسی

- **MonkeyCode** (اکنون با نام MonkeyAI در `chaitin/MonkeyAI`، مجوز AGPL-3.0) یک «فضای کار هوش مصنوعی برای تیم‌ها»ست: محیط توسعهٔ ابری برای هر تسک، مدیریت نیازمندی/اسپک، بازبینی خودکار PR، چند مدل، اشتراک «مهارت/قانون/MCP/متخصص» در تیم، اعتبار و سهمیه، و جریان طراحی با «سه کارت پیشنهادی + دکمهٔ یک دستهٔ دیگر». فقط ایده‌ها را برداشتیم؛ هیچ کد، پرامپت یا فایلی کپی نشد.
- ایده‌هایی که SINA باید خودش (مستقل) بسازد: **۱) قبل از ساخت سایت، ۳ جهت طراحی به‌صورت کارت تصویری با «یکی دیگر»** ، **۲) اسپک/برنامه قبل از ساخت و تأیید کاربر** ، **۳) دروازهٔ کیفیت خودکار بعد از ساخت (lint + اجرای واقعی + بازرسی چیدمان)** ، **۴) «مهارت/متخصص» قابل‌اشتراک برای ایجنت‌ها** ، **۵) صف پیام وقتی ایجنت مشغول است**.
- **بزرگ‌ترین کشف:** پروژهٔ **HyperFrames** از HeyGen (مجوز **Apache-2.0**، حدود ۱۱۲ هزار ستاره، به‌روز تا امروز) — HTML/CSS را به‌صورت قطعی (deterministic) به MP4 تبدیل می‌کند و برای ایجنت ساخته شده. روی سندباکس ما (ARM، بدون GPU) یک کلیپ ۴ ثانیه‌ای ۷۲۰p در **۷ ثانیه** رندر شد. از Remotion (مجوز شرکتی) و GSAP (منع استفاده در ابزارهای رقیب Webflow) دوری کردیم: انیمیشن‌ها فقط CSS خالص‌اند.
- **پیاده‌سازی شد (PR جدا):** حالت «موشن‌گرافیک» — پرامپت → اسپک صحنه با مسیر LLM خودمان (یا جایگزین قطعی بدون LLM) → قالب‌های صحنهٔ خود SINA (فقط CSS، متن escape‌شده، فارسی راست‌به‌چپ با فونت Vazirmatn) → رندر HyperFrames → MP4 با موسیقی نرم (رویه‌ای خودمان یا ACE-Step). پشت پرچم `MOTION_GRAPHICS_ENABLED` و پیش‌فرض **خاموش**؛ در حالت کمپین هم هیچ کاربری نمی‌تواند اجرا کند. ابزار CLI برای ساخت لوپ‌های تبلیغاتی خود سایت هم دارد.
- **۱۰ ارتقای برتر** (جدول پایین): HyperFrames، کیفیت سایت‌ساز با axe-core + Lighthouse، کتابخانه‌های بخش‌بندی MIT (shadcn/Magic UI/daisyUI)، مهارت‌های طراحی Apache-2.0 (Open Design / Anthropic frontend-design با ذکر منبع)، FLUX.2 klein 4B، Wan 2.2 TI2V-5B، Direct3D-V3 / TRELLIS.2، Kokoro / VoxCPM2، promptfoo برای ارزیابی، Playwright/Stagehand برای QA.
- **رد شد:** Remotion (مجوز شرکتی)، GSAP (بند رقابت با Webflow)، LTX-2.5 و ACE-Music V1 Flash و Qwen-Image-2.1 و Hunyuan3D (مجوز اختصاصی)، YuE2 و MusicGen (غیرتجاری)، Daytona و MonkeyCode (AGPL)، pa11y (LGPL، جایگزین MPL داریم).

---

## Part A — MonkeyCode (chaitin/MonkeyCode → chaitin/MonkeyAI)

**What it is now.** `github.com/chaitin/MonkeyCode` redirects to `chaitin/MonkeyAI` (AGPL-3.0, ~5.6k stars, 2,646 commits). The repo holds two products: **MonkeyCode** (enterprise AI development platform: Go backend + React frontend, Tauri desktop, Expo mobile, browser extension) and **MonkeyAI** (team AI workspace for office/coding/design with an admin console). The agent runtime is a git submodule `chaitin/OhMyAgent` (not publicly readable via API today).

Sources read (ideas only): `README.md`, `README.monkeycode.md`, `CONTEXT.md`, `guidelines.md`, `monkeyai/backend/README.en.md`, `monkeyai/backend/api/agent.en.md`, `docs/plans/monkeydesign-design-workflow.md`, `docs/plans/open-design-capabilities-integration.md`, `.monkeycode/MEMORY.md`, `.ohmyagent/skills/verify.md`, the `.monkeycode/specs/` and `backend/biz/` listings.

**Licence rule.** AGPL-3.0: if any of its code ran inside SINA's network service, SINA would have to publish its whole source under AGPL. So: study only, independent implementation, no copied code, prompts, schemas, assets or file layouts. (Same rule already applied in `docs/WEBSITE_CREATION.md`.)

| # | MonkeyCode / MonkeyAI capability | What it does (from their docs) | SINA today | Decision |
|---|---|---|---|---|
| A1 | Cloud dev environment per task | Every task runs in a real server-side VM/container: build, test, preview in the cloud; idle VMs are reclaimed (`biz/vmidle`) | Godot runner + website sandbox build in the backend container; no per-task VM | **Adopt idea, scaled down**: keep per-job temp dirs + hard timeouts (already) and add idle cleanup of job dirs. Real VMs are not free → skip. |
| A2 | Requirement / SPEC management | A requirement becomes a written spec + task list before coding (`.monkeycode/specs/<feature>/tasklist.md`) | Website v2 has a brief; game has a data plan; no user-visible plan | **Adopt (independent)**: show "plan → approve → build" for website/game/motion (competitor study already asked for "clarify chips + plan"). |
| A3 | Design flow with 3 picture cards + "another batch" | For a new page: pick template / design pattern / generate 3 design images; free-text box refines the next batch; every result traceable to the chosen direction | Theme picker (6 themes) | **Adopt (independent, high impact for web)**: 3 rendered design directions (screenshots of our own themes/sections) with "another batch" + optional hint, then build. |
| A4 | Design-system extraction & reuse | Extract a design system from a URL or project, save versioned, reuse across projects | Deterministic design system per build | **Adopt later**: save a user's design tokens as a reusable "style" (Style Dictionary, Apache-2.0). URL extraction only for the user's own site. |
| A5 | Automated quality gate | `check` = lint + runtime validation + layout inspection; verify skills run build + tests + real interaction; UI acceptance at 320/375/390/430/1280 px after fonts load | Website build has a repair loop; no automated a11y/perf/layout QA | **Adopt**: axe-core + Lighthouse + 5-viewport screenshots after each website build (see B-#2). |
| A6 | Multi-model routing | GLM, Kimi, MiniMax, Qwen, DeepSeek; switch by task or manually; LLM proxy (`biz/llmproxy`) with per-model credit multiplier | ProviderPool + task routes (coding/agent/chat) | **Already have**; add per-model credit multiplier only if paid models arrive. |
| A7 | Automated PR/MR code review | Agent reviews PRs | n/a for end users | **Skip for users**; for our own repo CI is enough. |
| A8 | Shared skills / rules / experts / MCP connectors with access control | Admin shares models, knowledge bases, skills, "experts" (role prompt + tools + rules + skills), MCP connectors; per-group grants; usage audit | MCP client/server (#213), agent registry, owner's "shared agent library" idea | **Adopt (independent)**: "Experts" = named presets for SINA agents (e.g. *Landing-page designer*, *Runner-game designer*); fits the owner's shared-library idea. |
| A9 | Credits, quotas, immutable ledger, per-group quota inheritance | Points per model/tool call, refresh cycles, immutable billing entries | Credits ledger + refunds (#133) | **Already have**; per-tool pricing table is a small add when needed. |
| A10 | Message queue while the agent works | Users can send several messages; they queue (`multi-message-send-queue`) | One prompt per job | **Adopt (small)**: queue follow-up edits on a running website/game job. |
| A11 | Background-agent notifications / presence | Desktop notifies when a background task ends | Job status polling; webhooks | **Adopt (small)**: web push / email on job finish (free: Web Push). |
| A12 | Project memory file | Agent writes learned build/test facts to `MEMORY.md` | n/a | **Skip** for users; we use repo docs. |
| A13 | Mobile ↔ desktop pairing, remote terminal | QR pairing, remote control tickets | n/a | **Skip** (not our product). |
| A14 | Self-host installer, enterprise private deployment | One-line install, 1 CPU/1 GB min | Render free + Docker | **Skip**. |
| A15 | Image gateway / design media tokens | Separate short-lived tokens per media target | Signed download tokens (assets3d, game preview) | **Already have** pattern; reuse for motion MP4s. |

**Top MonkeyCode ideas to build independently (ranked):** A3 design-direction cards → A5 quality gate → A2 plan-then-build → A8 experts → A10 message queue.

---

## Part B — open-source / open-weight scout

Rules applied: commercial use allowed, runnable on free infra, and no field restrictions that block SINA. Licences: MIT, Apache-2.0, BSD, MPL-2.0 (use unmodified as a dependency), CC0 and OpenRAIL-M-style without blocking clauses. Rejected: non-commercial, AGPL for embedded code, PolyForm, custom restrictive.

### 1) Motion graphics / promo video from a prompt

| Candidate | Repo | Licence (verified) | Activity | Fit |
|---|---|---|---|---|
| **HyperFrames** (HeyGen) | https://github.com/heygen-com/hyperframes (npm `hyperframes` 0.10.62) | **Apache-2.0** (repo + npm `license`) | pushed 2026-12-22, ~112k★ | HTML/CSS/JS → deterministic MP4/WebM/GIF; seeks CSS, Web Animations, Lottie, Three.js, Anime.js; CLI `render`, `check`, `snapshot`. **Tested here**: CSS-only 4 s 720p clip rendered in 7.2 s on ARM CPU (SwiftShader), 1 worker. **Chosen.** |
| Motion Canvas | https://github.com/motion-canvas/motion-canvas | MIT | last push 2026-07-02 | TS generator scenes; great for explainers but scenes are code → LLM-authored code needs a sandbox. Backup. |
| Revideo | https://github.com/redotvideo/revideo (now `midrender/revideo`) | MIT | last push 2026-07-16 | Motion Canvas fork with headless renderer; slower upstream. Backup. |
| editly | https://github.com/mifi/editly | MIT | last push 2025-05 | JSON → video slideshow via ffmpeg; simple, limited motion. |
| Lottie-web | https://github.com/airbnb/lottie-web | MIT | 2025-09 | Plays Lottie JSON; HyperFrames can seek it — future "sticker" layer. |
| Theatre.js | https://github.com/theatre-js/theatre | Apache-2.0 (core) | stale (2024-08) | Skip. |
| Remotion | https://github.com/remotion-dev/remotion | `NOASSERTION` — Remotion company licence (companies need a paid licence) | — | **Rejected** (owner rule). |
| GSAP | gsap.com | Webflow "No Charge" licence: **prohibits use in tools that let users build visual animations competing with Webflow** | — | **Rejected for SINA's generator** (HyperFrames' default examples use GSAP; SINA's compositions use pure CSS keyframes instead). |

### 2) Website builder quality

| Candidate | Repo | Licence | Upgrade for SINA |
|---|---|---|---|
| **axe-core** | https://github.com/dequelabs/axe-core | MPL-2.0 (use unmodified) | Automated accessibility audit of every generated site (contrast, labels, landmarks, RTL `lang/dir`). |
| **Lighthouse** | https://github.com/GoogleChrome/lighthouse | Apache-2.0 | Perf/SEO/best-practice score per build; show score badge; feed failures to the repair loop. |
| Unlighthouse | https://github.com/harlan-zw/unlighthouse | MIT | Whole-site Lighthouse scan for multi-page builds (CI only). |
| **shadcn/ui** | https://github.com/shadcn-ui/ui | MIT | Proven section/component recipes to replace hand-made ones in the website template. |
| **Magic UI** | https://github.com/magicuidesign/magicui | MIT | Animated landing sections (marquees, bento, number tickers) → "premium" look. |
| daisyUI | https://github.com/saadeghi/daisyui | MIT | Theme tokens; large theme set for the theme picker. |
| Open Props | https://github.com/argyleink/open-props | MIT | CSS custom-property scales (easing, shadows, gradients) for the deterministic design system. |
| Style Dictionary | https://github.com/style-dictionary/style-dictionary | Apache-2.0 | Save/export a user's design tokens (A4). |
| Adobe Leonardo | https://github.com/adobe/leonardo | Apache-2.0 | Contrast-safe palette generation from a brand colour. |
| Open Design skills | https://github.com/nexu-io/open-design | Apache-2.0 (competitor with paid cloud — use only Apache text with NOTICE, never send users there) | Design-direction/"anti-AI-slop" checklists for our website prompts. |
| Anthropic `frontend-design` skill | https://github.com/anthropics/skills/tree/main/skills/frontend-design | Apache-2.0 (LICENSE.txt in the skill folder; repo root has none) | Same: a design-quality checklist for the planner prompt (attribution needed). |
| screenshot-to-code | https://github.com/abi/screenshot-to-code | MIT | "Rebuild from a screenshot of my own site" mode; needs a vision model on our free routes (Gemini). |
| pa11y | https://github.com/pa11y/pa11y | LGPL-3.0 | Not needed (axe-core covers it). |

### 3) Video, music, 3D, voice, character consistency (open weights)

| Model | Card | Licence (card) | Free hosting | Note |
|---|---|---|---|---|
| **FLUX.2 klein 4B** | https://huggingface.co/black-forest-labs/FLUX.2-klein-4B | apache-2.0 | Cloudflare Workers AI free neurons (~104 neurons / 1024² image) | Multi-reference → consistent characters. **9B is `other` (non-commercial) → no.** |
| **Wan 2.2 TI2V-5B** | https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B | apache-2.0 | ZeroGPU only (both free slots used) | Still the best commercial-OK open video model found; ~1 short clip per daily quota. |
| Wan 2.1 T2V-1.3B | https://huggingface.co/Wan-AI/Wan2.1-T2V-1.3B | apache-2.0 | ZeroGPU | Smaller/faster, lower quality. |
| LTX-2.5 | https://huggingface.co/Lightricks/LTX-2.5 | other ("LTX-2.x community licence") | — | **Custom → not adopted** (owner may read). |
| HunyuanVideo 1.5 | https://huggingface.co/tencent/HunyuanVideo-1.5 | other (Tencent; territory limits) | — | Rejected. |
| **ACE-Step 1.5** | https://github.com/ace-step/ACE-Step-1.5 / `ACE-Music/acestep-v15-xl-turbo-diffusers` | MIT / mit | ZeroGPU slot `sina-music` (PR #237) | Already integrated, awaiting HF token. |
| ACE-Music V1 Flash (new, 2026-12-11) | https://huggingface.co/ACE-Music/ACE-Music-V1-Flash | other (ACE Music v1 Flash Community Licence; code Apache-2.0) | — | **Custom → not adopted** until the owner reads it. |
| YuE2 / MusicGen | — | cc-by-nc-sa / cc-by-nc | — | Rejected. |
| **TRELLIS.2 4B** | https://huggingface.co/microsoft/TRELLIS.2-4B | mit | ZeroGPU slot `sina-3d` | Textured 3D; replaces TripoSR. |
| **Direct3D-V3 (1.1)** (new, 2026-11/12) | https://huggingface.co/wushuang98/Direct3D-V3-1.1 | mit | ZeroGPU | New MIT image→3D candidate; benchmark vs TRELLIS.2 before choosing. |
| TripoSG | https://huggingface.co/VAST-AI/TripoSG | mit | ZeroGPU | Alternative. |
| Hunyuan3D 2.1 | https://huggingface.co/tencent/Hunyuan3D-2.1 | other (territory limits) | — | Rejected. |
| Kokoro 82M | https://huggingface.co/hexgrad/Kokoro-82M | apache-2.0 | CPU | English voice-over for promos (no Persian). |
| VoxCPM2 | https://huggingface.co/openbmb/VoxCPM2 | apache-2.0 | GPU | 30 languages incl. Arabic, **no Persian** listed; EN voice-over option. |
| Chatterbox | https://huggingface.co/ResembleAI/chatterbox | mit | GPU/CPU slow | EN voice-over with emotion control. |
| Z-Image-Turbo | https://huggingface.co/Tongyi-MAI/Z-Image-Turbo | apache-2.0 | (retired slot) | Kept in code. |
| Qwen-Image-Edit-2511 | https://huggingface.co/Qwen/Qwen-Image-Edit-2511 | apache-2.0 | GPU only | Strong editing; no free host. **Qwen-Image-2.1 is `qwen-research` → no.** |
| rembg | https://github.com/danielgatis/rembg | MIT (code; default u2net model Apache-2.0) | CPU | Background removal for sprites / product shots. |
| Real-ESRGAN | https://github.com/xinntao/Real-ESRGAN | BSD-3-Clause | CPU slow | Upscale stills for promos. |

### 4) Agent / orchestrator

| Candidate | Repo | Licence | Upgrade |
|---|---|---|---|
| **promptfoo** | https://github.com/promptfoo/promptfoo | MIT | Prompt regression evals for website/game/motion planners in CI (free, local). |
| Stagehand | https://github.com/browserbase/stagehand | MIT | Natural-language browser checks of generated sites (QA agent). |
| browser-use | https://github.com/browser-use/browser-use | MIT | Python alternative; heavier. |
| smolagents | https://github.com/huggingface/smolagents | Apache-2.0 | Reference for code-agent patterns (Python). |
| LangGraph.js | https://github.com/langchain-ai/langgraphjs | MIT | Durable agent graphs; our own loop is enough today. |
| OpenHands | https://github.com/OpenHands/OpenHands | MIT (repo licence) | Reference for coding-agent loop; too heavy to embed. |
| microsandbox | https://github.com/superradcompany/microsandbox | Apache-2.0 | microVM sandbox for model-authored code (needs KVM — not on Render free). |
| E2B | https://github.com/e2b-dev/E2B | Apache-2.0 | SDK free, hosted sandboxes paid → skip. |
| Mastra | https://github.com/mastra-ai/mastra | `NOASSERTION` (mixed licence) | Not adopted without reading. |
| Daytona | https://github.com/daytonaio/daytona | AGPL (archived) | Rejected. |

---

## Ranked top 10 (impact on the website first)

| Rank | Upgrade | Repo / model | Licence | What it upgrades in SINA | Free hosting | Effort | Risk |
|---|---|---|---|---|---|---|---|
| 1 | **Motion graphics mode** (prompt → scene JSON → MP4 with soft music) | heygen-com/hyperframes | Apache-2.0 | New VIDEO-world capability that works today without GPU; site's own promo loops for the campaign | CPU: GitHub Actions (promo loops) now; backend Docker only with `INSTALL_MOTION` (Chromium ~250 MB RAM/worker → tight on Render free 512 MB) | M | Medium: 0.x API churn (pinned), Chromium memory; telemetry disabled via `DO_NOT_TRACK=1` |
| 2 | **Website QA gate**: axe-core + Lighthouse + 5-viewport screenshots after each build | dequelabs/axe-core, GoogleChrome/lighthouse | MPL-2.0, Apache-2.0 | Fewer broken/ugly sites; score shown to user; failures fed to repair loop (MonkeyCode A5) | CPU, same Chromium as #1 | M | Low |
| 3 | **Design-direction cards** (3 rendered directions + "another batch") | own code; tokens via Open Props / Leonardo | MIT / Apache-2.0 | Users choose a look before the build (MonkeyCode A3) | CPU | M | Low |
| 4 | **Premium section library** for the website template | shadcn/ui, Magic UI, daisyUI | MIT | "Far better than mobile" landing sections (bento, marquee, tickers, pricing) | static | M | Low (keep attribution) |
| 5 | **Consistent characters + better images** | FLUX.2 klein 4B on Cloudflare | Apache-2.0 | CHARACTER world, website hero images, motion stills | Cloudflare free neurons | S | Low; neuron budget |
| 6 | **Planner evals in CI** | promptfoo | MIT | Stops prompt regressions in website/game/motion planners | GitHub Actions | S | Low |
| 7 | **Textured 3D** | TRELLIS.2 4B / Direct3D-V3 1.1 | MIT | 3D world quality | ZeroGPU slot `sina-3d` | M | Quota |
| 8 | **Real AI video clips** | Wan 2.2 TI2V-5B | Apache-2.0 | VIDEO world "real footage" (few per day) | needs a ZeroGPU slot (owner decision; both used) | L | Quota/slot |
| 9 | **English voice-over for promos** | Kokoro 82M | Apache-2.0 | Motion videos with narration (EN); Persian stays Piper | CPU | S | Low |
| 10 | **Natural-language QA agent** | Stagehand | MIT | Clicks through generated sites / games like a user | CPU + our free LLM routes | M | LLM quota |

## Implemented now (Part C)

- **#1 Motion graphics mode** — branch `feat/motion-graphics-hyperframes` (see `docs/MOTION_GRAPHICS.md`). Off by default (`MOTION_GRAPHICS_ENABLED=false`); during the launch campaign no visitor can run it.
- #2 (QA gate) is the next candidate: it reuses the same headless Chromium.

## Not done / open

- MonkeyCode's agent runtime (OhMyAgent submodule) was not readable; findings are from docs only.
- Wan 2.2 / TRELLIS.2 / Direct3D need a ZeroGPU slot decision by the owner (free account = 2 Spaces, both taken by music + 3D).
- Licences marked "custom" (LTX-2.5, ACE-Music V1 Flash, Qwen-Image-2.1, FLUX.2 klein 9B) were not read clause by clause; they stay rejected unless the owner reads and accepts them.

<p align="center">
  <img src="frontend/public/assets/logo-sina.png" alt="SINA AI STUDIO" width="190" />
</p>

<h1 align="center">🌌 SINA AI STUDIO</h1>

<p align="center">
  <strong>FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE</strong><br/>
  <em>یک درخواست؛ ساخت و تولید یکپارچه؛ نتیجه در یک پلتفرم</em>
</p>

<p align="center">
  <a href="https://github.com/sina6565/AI_Studio_AI/actions/workflows/ci.yml"><img src="https://github.com/sina6565/AI_Studio_AI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/Core%20Creation%20Workflows-Implemented-2ea44f" alt="Core creation workflows implemented" />
  <img src="https://img.shields.io/badge/Architecture-Provider%20Agnostic-0969da" alt="Provider agnostic architecture" />
  <img src="https://img.shields.io/badge/Languages-Persian%20%7C%20English-8250df" alt="Persian and English" />
</p>

<p align="center">
  <strong>✨ یک استودیوی هوش مصنوعی برای تبدیل ایده‌ها به محتوای دیجیتال و محصولات قابل استفاده.</strong>
</p>

SINA AI STUDIO یک پلتفرم یکپارچه برای ساخت و مدیریت خروجی‌های دیجیتال است. کاربر درخواستش را مطرح می‌کند و SINA مسیر ساخت را در همان محیط پیش می‌برد؛ از تولید محتوا تا آماده‌سازی پروژه‌های وب و تجربه‌های تعاملی.

هدف ساده است: به‌جای جابه‌جایی میان ابزارهای متعدد، از یک نقطه شروع کن و نتیجه را در یک فضای یکپارچه دریافت کن.

SINA AI STUDIO is a unified, multi-modal creative platform designed to turn natural-language instructions into digital outputs. It brings creation, orchestration, execution, preview, refinement, and delivery into one product experience. Its provider-agnostic architecture combines SINA's own orchestration layer with local and open-source components and replaceable AI provider adapters.

The core architecture is designed without a mandatory paid AI API. Local execution, open-source engines, and free-access provider options are prioritized; optional hosted providers can extend capabilities. Availability of provider-backed features depends on configuration, quotas, network access, and the selected provider's service conditions.

---

## ✨ What you can create

| قابلیت | وضعیت |
|---|---|
| 📝 تولید متن و ایده‌پردازی | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20tested-2ea44f" alt="Implemented and tested" /> |
| 🖼️ تولید تصویر و دارایی بصری | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20tested-2ea44f" alt="Implemented and tested" /> |
| 🌐 ساخت وب‌سایت | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20tested-2ea44f" alt="Implemented and tested" /> |
| 🎮 ساخت بازی‌های دوبعدی و سه‌بعدی در ۱۰ ژانر | <img src="https://img.shields.io/badge/✓-10%20registered%20genres-2ea44f" alt="Ten registered game genres" /> |
| 🎬 ویدئو و انیمیشن | <img src="https://img.shields.io/badge/Adapter%20integration-Available-0969da" alt="Adapter integration available" /> |
| 🎧 صدا و گفتار | <img src="https://img.shields.io/badge/✓-Local%20speech%20implemented-2ea44f" alt="Local speech implemented" /> |
| 🧊 تولید دارایی‌های سه‌بعدی GLB | <img src="https://img.shields.io/badge/✓-Procedural%203D%20assets-2ea44f" alt="Procedural 3D asset generation implemented" /> |
| 📱 اپلیکیشن موبایل و فضای کاری | <img src="https://img.shields.io/badge/✓-Mobile%20app%20implemented-2ea44f" alt="Mobile app implemented" /> |
| 🧬 شخصیت‌ها و محیط‌های سه‌بعدی | <img src="https://img.shields.io/badge/Integration%20path-Available-0969da" alt="Integration path available" /> |
| 📁 مدیریت پروژه‌ها و خروجی‌ها | <img src="https://img.shields.io/badge/✓-Implemented-2ea44f" alt="Project and output management implemented" /> |

### 🟢 Verified and tested

- **Text generation** — successfully tested.
- **Image generation** — successfully tested.
- **Website Builder v2** — live creation flows tested in Persian and English, with preview, editing and export.
- **One-Prompt Game Builder** — ten registered genres across 2D and 3D, Persian/English genre detection, explicit genre selection, vetted gameplay templates, real Godot headless self-tests, browser export and playable web builds.
- **Mobile application** — React Native application with SINA home experience, six creative worlds, Game and Website builders, authentication flow, projects, jobs, progress and cancellation, and Persian/English interface.
- **3D asset generation** — one-prompt procedural GLB generation with a built-in CPU path, structural validation, storage and signed downloads; optional GPU image-to-3D worker integration.
- **Local speech synthesis** — Piper integration is implemented; Persian voice output depends on installing a compatible voice model.

تیک سبز برای قابلیت‌هایی استفاده می‌شود که پیاده‌سازی و آزمون اجرایی یا خودکار آن‌ها شواهد مشخص دارد. موارد وابسته به سرویس بیرونی، مدل، اعتبار مصرفی، میزبان یا پیکربندی لازم با وضعیت اتصال/یکپارچه‌سازی مشخص شده‌اند؛ وجود آداپتور به‌تنهایی به معنی دسترس‌پذیری دائمی سرویس بیرونی نیست.

---

## 🚀 One request. One creative studio.

<p align="center">
  <img src="https://img.shields.io/badge/01-Your%20idea-6f42c1?style=for-the-badge" alt="Your idea" />
  <img src="https://img.shields.io/badge/02-Creation-0969da?style=for-the-badge" alt="Creation" />
  <img src="https://img.shields.io/badge/03-Your%20result-2ea44f?style=for-the-badge" alt="Your result" />
</p>

```mermaid
flowchart LR
    A["💡 Your idea"] --> B["🌌 SINA AI STUDIO"]
    B --> C["📝 Text"]
    B --> D["🖼️ Images"]
    B --> E["🌐 Websites"]
    B --> F["🎮 Games"]
    B --> G["🎬 Media"]
    C --> H["✨ Your result"]
    D --> H
    E --> H
    F --> H
    G --> H
```

## 🌠 The SINA experience

- 🎯 **Start with one prompt:** describe what you want to make.
- 🧠 **One connected workspace:** keep creation and project work together.
- 🛠️ **Build and refine:** review the result, make changes and continue.
- 📦 **Keep your outputs:** access the files and results produced by your work.
- 🌍 **Persian and English:** designed for a multilingual experience.

## 🎮 One prompt to a playable game

SINA's Godot engine-tool layer goes beyond static scene mockups. A natural-language game prompt can be transformed into a Godot 4 project through SINA-authored engine tools and a constrained build pipeline. The builder currently supports **ten registered game genres** across 2D and 3D: 3D collect-them-all arena, 2D platformer, 2D top-down shooter, 2D endless runner, 3D lane runner, Match-3 puzzle, endless flyer, quiz/trivia, top-down racing, and tower defense. The registry provides bilingual names, summaries, orientation, controls, and genre-specific build templates.

The pipeline includes prompt interpretation through an available language model or SINA's deterministic Persian/English planner, automatic genre detection or explicit genre selection, project and scene creation, vetted gameplay templates, script checks, headless execution, automated self-test, browser export, Chromium boot validation, and project packaging. Genre selection is available through the API and Studio; the public genre registry supplies bilingual names, summaries and controls.

The deterministic planner path does not require an AI provider. A configured free text provider can optionally contribute to the game plan. The Godot engine is open source and pinned in the build pipeline.

**Engineering evidence:** [PR #125 — SINA Godot 4 headless engine-tool layer and one-prompt playable web game](https://github.com/sina6565/AI_Studio_AI/pull/125). Its merged CI coverage includes real Godot headless integration, prompt-to-project export checks, browser boot validation, and a Docker smoke test under a 512 MB memory limit.

### 🎮 Registered game genres

The current public game registry contains twelve genres:

| Genre | Dimension | Orientation |
|---|---:|---|
| 3D collect-them-all arena | 3D | Landscape |
| 2D platformer | 2D | Landscape |
| Top-down shooter | 2D | Landscape |
| 2D endless runner | 2D | Landscape |
| 3D lane runner | 3D | Landscape |
| Match-3 puzzle | 2D | Portrait |
| Endless flyer | 2D | Portrait |
| Quiz / trivia | 2D | Portrait |
| Top-down racing | 2D | Portrait |
| Tower defense | 2D | Portrait |
| Sliding puzzle | 2D | Portrait |
| Maze | 2D | Portrait |

Each registered genre has bilingual game text, keyboard and touch controls, scoring, win/loss and restart behavior, plus a Godot headless self-test. The registry and its build/test rules are documented in [Game genres](docs/GAME_GENRES.md). CI builds English and Persian samples for registered genres and validates playable browser output; this does not mean every genre has identical long-duration soak coverage.

## 🌐 Website Builder

Website Builder v2 turns a natural-language prompt into a multi-page React and TypeScript website. Its workflow plans the page structure, generates the project, compiles it in an isolated sandbox, checks the output, attempts targeted repairs when needed, and provides a live preview plus downloadable source project. Persian and English creation flows are supported. A deterministic standalone-HTML template engine remains available as a provider-independent fallback.

The generated sites are responsive, client-side projects. Hosted publishing, custom domains, backend services, databases, authentication, payments and real form submission are separate capabilities and are not implied by source export.

## 📱 Mobile application

The SINA mobile application is built with React Native and TypeScript. It includes the branded SINA home experience with six creative worlds (Game, Web, Video, Audio, Character and 3D), a prompt-first workflow, Game and Website builders, authentication, project management, job tracking, progress display, refresh and cancellation. The interface supports Persian and English, including right-to-left layout handling.

## 🧊 3D asset generation

SINA includes a one-prompt 3D asset workflow that produces GLB assets through a built-in procedural CPU provider. The pipeline includes bilingual prompt planning, parametric asset generation, PBR materials, structural GLB validation, storage and signed download links. An optional GPU image-to-3D worker can extend the workflow when configured.

## 🔊 Audio and speech

The platform includes a local Piper text-to-speech integration. Persian speech output requires a compatible Persian voice model to be installed and configured. Other audio-generation services remain dependent on their respective provider adapters and service availability.

## 🎬 Video, animation, and media

The architecture supports optional media-provider integrations. Actual generation requires a compatible adapter, configured endpoint or credentials, and available provider capacity. This README does not represent an unconfigured external service as a continuously available built-in service.

## 🧬 3D creation and external engines

SINA's broader engine/worker integration direction includes external 3D production workflows, such as Blender and Unreal Engine worker adapters. Availability of a complete end-to-end 3D character or environment generation flow depends on the relevant worker, runtime, and provider configuration.

## 🧠 SINA orchestration and provider architecture

SINA is not tied to one model vendor. Its architecture separates product capabilities from the providers that execute them.

- **SINA Orchestrator:** coordinates jobs, execution paths, progress, results, and error handling.
- **Provider Registry and Router:** register configured providers and select compatible providers by capability.
- **Provider adapters:** allow hosted, local, open-weight, and open-source model services to be added or replaced.
- **Fallback-ready design:** supports alternate execution paths where the relevant providers and policies are configured.
- **Local execution:** supports self-hosted components such as Piper and the Godot engine.
- **Queue flexibility:** supports inline execution and automatic queue selection; Redis-backed processing can be enabled when required.
- **Secure execution boundaries:** validates inputs, constrains engine operations, isolates generated game code by default, and protects preview access.

No single paid AI API, proprietary model vendor, hosted GPU provider, or cloud platform is intended to be a mandatory dependency for the core architecture. Actual availability of optional provider-backed features depends on configuration, quotas, network access, and provider service conditions.

## 🏗️ Technology foundation

| Layer | Current implementation |
|---|---|
| Web application | React, TypeScript, Vite |
| Mobile application | React Native, TypeScript |
| Backend API | Node.js, Express, TypeScript |
| Data layer | MongoDB / Mongoose |
| Background jobs | Bull/Redis where configured; inline and automatic modes |
| AI orchestration | SINA Orchestrator, Provider Registry, capability-based Router |
| Website output | Multi-page React + TypeScript project (v2), plus standalone HTML fallback |
| Game engine | Godot 4.7.2 headless tool layer and web export |
| Local speech | Piper integration |
| 3D assets | Procedural GLB generation with optional GPU worker adapter |
| 3D extension | External Blender / Unreal Engine worker integration path |

## 🔬 Quality, validation, and engineering

The repository includes backend and frontend test suites, build checks, provider and orchestration tests, website-builder validation, mobile application tests, 3D asset validation, and dedicated Godot end-to-end CI coverage. The Godot CI path exercises real engine execution, error detection, project packaging, web export, browser startup, and constrained-container execution. Genre CI builds both English and Persian samples for every registered game type and checks playable browser output.

See the [CI workflows](https://github.com/sina6565/AI_Studio_AI/actions), [Architecture](ARCHITECTURE.md), and [merged Godot engine milestone](https://github.com/sina6565/AI_Studio_AI/pull/125).

## 🚦 Release readiness

The main-branch CI pipeline is green for the checks represented by the workflow, including build, automated tests and the Godot game-generation path. A green CI run is not, by itself, proof of production readiness.

The initial public-release gate remains open until the deployed site is smoke-tested, the Android package is built and installed on a physical device, production API and database/queue connectivity are verified, and at least one configured provider workflow succeeds end to end with an accessible result. Human acceptance testing is planned for a controlled cohort of 5–15 invited testers; no completed human test cohort is claimed here.

See [Initial Release Gate](docs/release/INITIAL-RELEASE-GATE.md) and [Human Acceptance Testing protocol](docs/release/HUMAN_ACCEPTANCE_TESTING.md) for the evidence checklist and entry/exit criteria. Paid providers, paid infrastructure and billing are not enabled as part of release work without explicit owner approval.

## 🪐 Product vision

SINA is being built as a creative AI super-platform: one place for text, images, websites, games and rich digital experiences. The goal is to make complex creation workflows feel straightforward, while keeping the experience focused on what users can make—not on the tools working behind the scenes.

SINA AI STUDIO is designed for a global creator ecosystem: one connected environment to move from an idea to content, websites, playable games, and connected digital experiences. Its ambition is to own the orchestration, workflow, execution, and delivery layer while keeping models, providers, engines, and infrastructure modular.

## 🗺️ What's next

- 🎮 Expand the ten-genre game builder with richer mechanics, visual assets, sound and iterative editing.
- 🎬 Bring video and animation provider workflows to verified live use across configured environments.
- 🎧 Expand audio and speech creation workflows beyond the local Piper path.
- 🧬 Expand procedural 3D assets into richer character and environment workflows through connected workers and engines.
- 📱 Continue mobile development and device-level validation.
- 🚀 Strengthen the complete platform experience for release.

These roadmap items remain visible as ongoing expansion and validation work; completed capabilities above are not downgraded or hidden by this list.

## 📚 Project

- **Repository:** [sina6565/AI_Studio_AI](https://github.com/sina6565/AI_Studio_AI)
- **Development status:** Active development
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **CI and validation:** [GitHub Actions](https://github.com/sina6565/AI_Studio_AI/actions)
- **Languages:** Persian and English
- **Founder and sole owner:** M. Safarpour (Mehdi Safarpour)
- **Ownership statement:** SINA AI STUDIO is solely owned by M. Safarpour (Mehdi Safarpour). See [OWNERSHIP.md](OWNERSHIP.md) and [LICENSE](LICENSE) for the ownership declaration and third-party rights.
- **Owner and operator of the service:** Mahdi Safarpour (M. Safarpour), owner of the GitHub account `sina6565`, named as the operator in the Terms of Use and Privacy Policy. (The first name is also transliterated “Mehdi” in [LICENSE](LICENSE) and [OWNERSHIP.md](OWNERSHIP.md); both spellings refer to the same person.)
- **Copyright:** © 2026 Mahdi Safarpour (M. Safarpour). All rights reserved. Third-party components keep their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the [license audit](docs/LICENSE_AUDIT.md).

---

<p align="center">
  <strong>🌌 SINA AI STUDIO</strong><br/>
  <em>FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE</em><br/><br/>
  👑 <strong>Founder &amp; Sole Owner: M. Safarpour (Mehdi Safarpour)</strong>
</p>

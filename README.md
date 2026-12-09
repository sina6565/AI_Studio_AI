<!--
SINA AI STUDIO — Global product overview
Keep capability status aligned with merged code and repeatable tests.
-->

<p align="center">
  <img src="frontend/public/assets/logo-sina.png" alt="SINA AI STUDIO" width="190" />
</p>

<h1 align="center">🌌 SINA AI STUDIO</h1>

<p align="center">
  <strong>ONE PROMPT. A COMPLETE CREATIVE AI STUDIO.</strong><br/>
  <em>از یک ایده تا خلق تجربه‌ها و محصولات دیجیتال؛ در یک پلتفرم یکپارچه</em>
</p>

<p align="center">
  <a href="https://github.com/sina6565/AI_Studio_AI/actions/workflows/ci.yml"><img src="https://github.com/sina6565/AI_Studio_AI/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/Core%20Creation%20Workflows-Implemented-2ea44f" alt="Core creation workflows implemented" />
  <img src="https://img.shields.io/badge/Architecture-Provider%20Agnostic-0969da" alt="Provider agnostic architecture" />
  <img src="https://img.shields.io/badge/Languages-Persian%20%7C%20English-8250df" alt="Persian and English" />
</p>

<p align="center">
  <strong>یک استودیوی خلاقیت هوش مصنوعی؛ از تولید محتوا تا ساخت وب‌سایت و بازی قابل اجرا.</strong>
</p>

SINA AI STUDIO is a unified, multi-modal AI creation platform designed to turn natural-language instructions into useful digital outputs. Instead of forcing creators to move between disconnected tools, SINA brings creation, orchestration, execution, preview, refinement, and delivery into one product experience.

The platform combines its own orchestration layer with a provider-agnostic architecture, local and open-source components, and replaceable AI provider adapters. Its core workflows are designed to operate without a mandatory paid AI API. Optional hosted providers can extend capabilities, but a paid model subscription is not the foundation of the platform.

SINA is built for a global audience, with Persian and English experiences and an architecture intended to expand across models, engines, runtimes, and modalities.

---

## ✨ Core capabilities

The following capabilities are implemented in the repository's main branch. Their execution paths and automated checks are represented in the codebase and CI.

| Capability | Product capability | Status |
|---|---|---|
| 🧠 **AI text generation** | Natural-language creation and prompt-driven workflows | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20tested-2ea44f" alt="Implemented and tested" /> |
| 🎨 **AI image generation** | Prompt-based visual asset generation through provider routing | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20tested-2ea44f" alt="Implemented and tested" /> |
| 🌐 **Website Builder** | Generate responsive websites, preview, edit source, and export standalone HTML | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20tested-2ea44f" alt="Implemented and tested" /> |
| 🎮 **One-Prompt Game Builder** | Turn a natural-language prompt into a Godot project, run automated gameplay checks, export a playable web build, and package the project | <img src="https://img.shields.io/badge/✓-Implemented%20%26%20E2E%20tested-2ea44f" alt="Implemented and end-to-end tested" /> |
| 🔊 **Local speech synthesis** | Self-hosted Piper text-to-speech path, including Persian voice support where a compatible model is installed | <img src="https://img.shields.io/badge/✓-Implemented-2ea44f" alt="Implemented" /> |
| 🎬 **Video and advanced media** | Extensible provider-adapter path for optional media services | <img src="https://img.shields.io/badge/Adapter%20integration-Available-0969da" alt="Adapter integration available" /> |
| 🧩 **3D and external engine workflows** | Engine/worker integration architecture for extending creation into 3D production pipelines | <img src="https://img.shields.io/badge/Integration%20path-Implemented-0969da" alt="Integration path implemented" /> |

**Status terminology:** “Implemented & tested” identifies a core workflow with implementation and automated or recorded execution checks. Optional provider adapters and external workers require their corresponding service, model, credentials, or host to be configured. Their presence does not mean every third-party service is continuously available.

## 🎮 From one prompt to a playable game

SINA's Godot engine-tool layer is a major step beyond static scene mockups. A game prompt can be transformed into a real Godot 4 project through SINA-authored engine tools and a constrained build pipeline.

The E1 pipeline includes:

1. Interpret a game prompt using an available language model or SINA's deterministic Persian/English planner.
2. Create and configure a Godot project and scene structure.
3. Generate and attach gameplay scripts using vetted templates and guarded tooling.
4. Check scripts and run the project headlessly.
5. Execute an automated self-test and verify the game reaches its pass condition.
6. Export a browser-playable build and verify that it boots in Chromium.
7. Package the Godot project for download and further editing.

The engine workflow is designed to run without an AI provider for its deterministic planner path. When a free text provider is configured, it can contribute to the game plan. The Godot engine itself is open source and pinned in the build pipeline.

**Engineering evidence:** [PR #125 — SINA Godot 4 headless engine-tool layer and one-prompt playable web game](https://github.com/sina6565/AI_Studio_AI/pull/125). The merged CI workflow includes real Godot headless integration tests, prompt-to-project export checks, browser boot validation, and a Docker smoke test under a 512 MB memory limit.

## 🌐 Website creation

The Website Builder provides a deterministic, provider-independent path for creating standalone responsive HTML from a validated website specification. The web experience supports preview, source editing, and HTML export. The live Website Builder v2 flows have been tested in Persian and English.

This workflow does not require a paid AI provider to generate the website structure. Hosted publishing and AI-authored website copy are separate integrations, not implied by HTML export.

## 🧠 SINA orchestration and provider architecture

SINA is not tied to one model vendor. Its architecture separates product capabilities from the providers that execute them.

- **SINA Orchestrator:** coordinates jobs, execution paths, progress, results, and error handling.
- **Provider Registry and Router:** register configured providers and select compatible providers by capability.
- **Provider adapters:** allow new hosted, local, open-weight, and open-source model services to be added or replaced.
- **Fallback-ready design:** supports alternate execution paths where the relevant providers and policies are configured.
- **Local execution:** supports self-hosted components such as Piper and the Godot engine.
- **Queue flexibility:** supports inline execution and automatic queue selection; Redis-backed processing can be enabled when required.
- **Secure execution boundaries:** validates inputs, constrains engine operations, isolates generated game code by default, and protects preview access.

No single paid AI API, proprietary model vendor, hosted GPU provider, or cloud platform is intended to be a mandatory dependency for the core architecture. Actual availability of optional provider-backed features depends on configuration, quotas, network access, and the selected provider's service conditions.

## 🌍 Designed for a global creator ecosystem

- **One creative workspace:** text, visuals, websites, games, and connected media workflows.
- **Natural-language interaction:** describe the intended result rather than learning multiple specialist tools.
- **Persian and English:** multilingual product experience and prompt handling.
- **Open architecture:** add or replace models, providers, engines, agents, and execution environments.
- **User-oriented outputs:** preview, refine, export, play, or package the created work.
- **Cost-conscious infrastructure:** prioritize open-source engines, local execution, free-access providers, and optional integrations over mandatory paid APIs.

## 🏗️ Technology foundation

| Layer | Current implementation |
|---|---|
| Web application | React, TypeScript, Vite |
| Mobile application | React Native, TypeScript |
| Backend API | Node.js, Express, TypeScript |
| Data layer | MongoDB / Mongoose |
| Background jobs | Bull/Redis where configured; inline and automatic modes |
| AI orchestration | SINA Orchestrator, Provider Registry, capability-based Router |
| Website output | Standalone responsive HTML |
| Game engine | Godot 4.7.2 headless tool layer and web export |
| Local speech | Piper integration |
| 3D extension | External Blender / Unreal Engine worker adapter |

## 🔬 Quality, validation, and engineering

The repository includes backend and frontend test suites, build checks, provider and orchestration tests, website-builder validation, and dedicated Godot end-to-end CI coverage. The Godot CI path exercises real engine execution, error detection, project packaging, web export, browser startup, and constrained-container execution.

See the [CI workflows](https://github.com/sina6565/AI_Studio_AI/actions), [Architecture](ARCHITECTURE.md), and [merged Godot engine milestone](https://github.com/sina6565/AI_Studio_AI/pull/125).

## 🚀 Product direction

SINA AI STUDIO is being developed as a global creative AI platform: a unified environment where people can move from an idea to content, websites, playable games, and connected digital experiences.

The long-term direction is broader than a collection of model interfaces. SINA's ambition is to own the orchestration, workflow, execution, and delivery layer—giving users one coherent studio while keeping the underlying models and infrastructure modular.

## 📚 Project

- **Repository:** [sina6565/AI_Studio_AI](https://github.com/sina6565/AI_Studio_AI)
- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **CI and validation:** [GitHub Actions](https://github.com/sina6565/AI_Studio_AI/actions)
- **Primary languages:** Persian and English
- **Founder:** M. Safarpour

---

<p align="center">
  <strong>🌌 SINA AI STUDIO</strong><br/>
  <em>ONE PROMPT. A COMPLETE CREATIVE AI STUDIO.</em><br/><br/>
  <strong>Built to create. Designed to scale.</strong>
</p>

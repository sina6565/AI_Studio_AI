<!-- SINA AI STUDIO -->
<p align="center">
  <img src="frontend/public/assets/logo-sina.png" alt="SINA AI STUDIO" width="150" />
</p>

<h1 align="center">SINA AI STUDIO</h1>

<p align="center">
  <strong>FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE</strong><br />
  One request. Intelligent orchestration. Creative results.
</p>

<p align="center">
  <a href="https://github.com/sina6565/AI_Studio_AI">GitHub Repository</a>
  ·
  <a href="https://github.com/sina6565/AI_Studio_AI/actions">Build & Test Results</a>
  ·
  <a href="docs/">Documentation</a>
</p>

---

## About

**SINA AI STUDIO** is an independent AI creation platform built around a unified workflow: describe what you want, let the platform coordinate the work, and receive a usable result.

The project brings together AI-assisted content creation, website building, mobile experiences, and a growing set of tools for software and game creation. Its long-term direction is one studio for turning ideas into digital products.

## Project progress

The checkmarks below are reserved for capabilities with successful implementation and test evidence. A green CI run does not, by itself, mean the product has been deployed to production.

### Verified and working

- [x] **Website Builder v2** — creates multi-page React/TypeScript websites from a prompt.
- [x] **Website preview and export** — sandboxed build, preview, editing, automatic repair attempts, and ZIP export.
- [x] **Persian and English website flows** — both live test flows passed.
- [x] **Cloudflare Workers AI integration** — text and image generation paths tested successfully.
- [x] **Provider fallback** — Pollinations fallback integrated for text/image generation.
- [x] **Pollinations request hardening** — limits and error handling added for provider failures and rate limits.
- [x] **Android build pipeline** — Android APK build completed successfully.
- [x] **Automated repository checks** — latest main-branch CI passed, including backend/frontend checks, Docker smoke test, mobile type-check, and worker tests.
- [x] **Secret scanning** — latest main-branch secret-scan workflow passed.

### In progress / not yet verified end-to-end

- [ ] Public production deployment and live environment configuration.
- [ ] Durable job queue that preserves jobs across service restarts.
- [ ] Physical Android-device testing and release signing.
- [ ] Complete one-prompt-to-playable-game workflow.
- [ ] Persian text-to-speech verification.
- [ ] Production-ready video, animation, and 3D creation workflows.

## What we're building

| Area | Direction |
| --- | --- |
| AI orchestration | Coordinate agents, providers, and multi-step tasks |
| Website creation | Generate, preview, edit, and export websites |
| Image and text | Route generation through available AI providers |
| Audio and speech | Build speech and audio workflows |
| Video and animation | Develop media-generation workflows |
| Game creation | Turn prompts into playable game projects |
| Mobile | Bring the studio experience to Android and other devices |

## Technology

- **Web:** React, TypeScript, Vite
- **Backend:** Node.js, Express, TypeScript
- **Mobile:** React Native, Expo
- **AI providers:** Cloudflare Workers AI, Pollinations, and modular provider integrations
- **Infrastructure:** Docker, MongoDB, Redis/Bull-based job processing

## Repository map

```text
.
├── apps/       # Applications
├── backend/    # API, orchestration, providers, and jobs
├── frontend/   # Web application
├── mobile/     # Mobile application
├── packages/   # Shared packages
├── tools/      # Developer and automation tools
└── docs/       # Project and engineering documentation
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Providers](docs/PROVIDERS.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Game creation](docs/GAME_CREATION.md)
- [Security](docs/SECURITY.md)
- [Development](docs/DEVELOPMENT.md)

## Current release position

The website-generation workflow and the main automated checks have reached verified milestones. The project is **not yet presented as a public production release**: deployment, durable job processing, physical-device validation, and complete game-generation verification remain open.

---

<p align="center">
  <strong>SINA AI STUDIO</strong><br />
  <em>FROM A SINGLE IDEA TO AN ENTIRE UNIVERSE</em>
</p>

<sub>Project status reviewed: 7 December 2026 · Status is updated as implementation and tests are verified.</sub>

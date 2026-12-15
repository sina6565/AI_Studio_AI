# Website Builder

SINA has two website engines behind the same authenticated `website_build` job type:

| Engine | Input | Output | Needs an AI provider |
| --- | --- | --- | --- |
| **v2 (default in the UI)** | one natural-language `prompt` | a real multi-page React 18 + TypeScript project, built and verified, with a live preview and a source zip | yes (free text providers only); falls back to the template engine when none is available |
| Template (legacy / fallback) | fixed spec: `name`, `tagline`, `description`, `kind`, `palette`, `language`, `contactEmail?` | one standalone HTML file | no |

The job type picks the engine from the input shape: an input with a `prompt` field is v2; the legacy spec keeps working unchanged.

## v2 pipeline

```
prompt ─► Planner ─► Generator ─► Sandbox build ─► Verify ─┬─► Artifacts (preview + zip)
                                         ▲                 │
                                         └──── Repair ◄────┘  (max 3 iterations, then honest failure)
```

Code: `backend/src/website/v2/` (`WebsiteV2Service.ts`, `SandboxBuilder.ts`, `pathSafety.ts`, `prompts.ts`, `runner.ts`, `artifacts.ts`, `zip.ts`), routes in `backend/src/api/routes/website.ts`, orchestration in `Orchestrator.executeJob`.

1. **Planner.** One `text_generation` call through the existing routing (`Router` → Provider Pool → Pollinations/Gemini/NVIDIA NIM/OpenCode, whichever is configured and free). The reply is normalised and validated with zod (`sitePlanSchema`): 1–6 pages (first page is `/`), 1–8 sections per page, unique ids/paths, `#rrggbb` palette, `en` or `fa`. Persian prompts (or `language: "fa"`) produce a right-to-left site. An invalid plan gets one retry with the validation errors; a second failure fails the job.
2. **Generator.** `src/App.tsx` (routes) and `src/siteConfig.ts` are rendered deterministically from the plan. The LLM then writes `src/styles.css`, `src/components/Layout.tsx` and one `src/pages/<Name>Page.tsx` per page, one small call each, as strict JSON `{"files":[{"path","content"}]}`. Free tiers truncate long replies, so each file has a size budget (`WEBSITE_V2_MAX_FILE_CHARS`, default 3500) and a truncated JSON reply is continued (up to `WEBSITE_V2_MAX_CONTINUATIONS`, default 2) and stitched.
3. **Sandbox build.** Each build gets a fresh `mkdtemp` directory. Template-owned files (`src/main.tsx` with `HashRouter`, `tsconfig.json`, `src/global.d.ts`) are copied from `backend/website-template/`, whose `node_modules` (react, react-dom, react-router-dom, typescript, esbuild) are installed **once** at Docker build time and symlinked — no per-build `npm install`, no network. `tsc --noEmit` and `esbuild --bundle --minify --format=iife` run as child processes with argument arrays (never a shell), a scrubbed environment (no server secrets), wall-clock timeouts and capped output. esbuild was chosen over Vite for low memory on 512 MB instances. Builds are serialised per process.
4. **Verify + repair.** Static safety checks, TypeScript errors and esbuild errors are collected. On failure the errors plus the implicated files go back to the LLM for a targeted patch (only changed files). At most `WEBSITE_V2_MAX_REPAIRS` (default 3) repairs; if the site still fails, the job fails with code `WEBSITE_BUILD_FAILED` and the real compiler errors. Website failures are non-retryable at the queue level, so the pipeline is not silently re-run, and success is never faked.
5. **Artifacts.** The built `dist/` and `source.zip` are written to `WEBSITE_ARTIFACT_DIR` (default `<tmp>/sina-website-artifacts/<jobId>`). The source files, plan, file list, build/repair log and artifact metadata are stored on the Job (`output.metadata`; files are omitted from `result` and from job lists). If local disk was wiped (free hosts), the preview is rebuilt from the stored source without calling the LLM.

### Safety model

Generated code is untrusted and is **compiled, never executed on the server**.

- Paths: only `src/**/*.{ts,tsx,css}` and `styles/**/*.css`; no `..`, absolute paths, backslashes or null bytes; template files cannot be overwritten; every write is re-checked to resolve inside the sandbox. Limits: 40 files, 80 KB per file, 600 KB total; bundle ≤ 3 MB, site ≤ 6 MB.
- Imports: only `react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, `react-router-dom` and relative files inside the project.
- Code: no `fetch`/XHR/WebSocket/EventSource/sendBeacon, `eval`, `new Function`, dynamic `import()`, `require`, storage/cookies, `window.top/parent/opener`, `<script>`, remote `src` URLs, or CSS `@import`/`url()` other than `data:`.
- Preview: served with `Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'none'; form-action 'none'; sandbox allow-scripts allow-forms allow-popups`, so the site runs in an opaque origin with no network and cannot read the studio's token, even when opened in a new tab. The frontend iframe is also `sandbox="allow-scripts allow-forms allow-popups"` (no `allow-same-origin`).

### API

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `POST /api/v1/jobs` `{ "type": "website_build", "input": { "prompt": "...", "language": "auto" \| "en" \| "fa" } }` | Bearer | create a v2 build |
| `GET /api/v1/jobs/:jobId` | Bearer | status; `progress.stage` is one of `planning`, `generating_layout`, `generating_page` (`details.page/index/total`), `building`, `repairing` (`details.iteration/maxRepairs/errors`), `rebuilding`, `packaging`, `completed` |
| `GET /api/v1/website/:jobId/preview-url` | Bearer (owner) | 1-hour tokenized preview URL |
| `GET /api/v1/website/preview/:jobId/:token/*` | token in path | serves the built static site (works in an iframe) |
| `GET /api/v1/website/:jobId/source.zip` | Bearer (owner) | runnable Vite + React + TS project (`npm install && npm run dev`) |
| `POST /api/v1/website/:jobId/edit` `{ "instruction": "..." }` | Bearer (owner) | queues a new job that regenerates only the changed files, then rebuilds and verifies |

### Frontend

`frontend/src/pages/WebsiteBuilder.tsx`: one prompt box (fa/en UI, site language Auto/English/Persian), live progress stages, sandboxed iframe preview, open in new tab, download source, and "edit with a prompt". Legacy template results are still shown via `srcdoc`.

## Limits (be honest with users)

- **Free providers only.** The keyless Pollinations tier allows about one reply every 45 seconds per IP and caps reply length, so a 4-page site takes ~6–12 LLM calls and several minutes; the pipeline waits on the provider's rate-limit hint. Quality depends on the free model in use.
- **Static, client-side sites.** No backend, database, auth, payments, real form submission, analytics, remote images or web fonts. Forms show a local confirmation only.
- **Previews are temporary.** Tokens expire after one hour (request a new URL); artifacts on local disk are ephemeral on free hosts but are rebuilt from stored source on demand. Hosted publishing, custom domains and DNS are not implemented.
- **Verification is compile-level.** TypeScript + bundling + static safety checks. Runtime behaviour is not executed server-side (deliberately, for safety), so a site that compiles can still have a visual or runtime bug.
- **Memory.** `tsc` is capped at `WEBSITE_V2_TSC_MAX_OLD_SPACE_MB` (default 256). Set `WEBSITE_V2_TYPECHECK=false` on very small instances (esbuild still catches syntax/import errors).

## Configuration

See `backend/.env.example` (`WEBSITE_TEMPLATE_DIR`, `WEBSITE_ARTIFACT_DIR`, `WEBSITE_V2_*`). Local setup: `npm ci --prefix backend/website-template`.

## Credits

The per-task build → test → repair loop is inspired by the concept described by [chaitin/MonkeyCode](https://github.com/chaitin/MonkeyCode). MonkeyCode is AGPL-3.0; only the idea was used — no code from it was copied or adapted.

## Template engine (legacy / fallback)

The deterministic template engine (`backend/src/website/WebsiteBuilderService.ts`) creates a responsive standalone HTML page from the fixed spec above, needs no provider, and is used automatically for prompt jobs when no text provider is configured (`metadata.engine = "template-fallback"`).

# Free AI providers — check of 19 December 2026

Rule for SINA: **free resources only**. A provider is accepted only if its free use (1) needs no card, (2) is allowed in a commercial / production app, and (3) is a standing free tier, not one-off trial credits. Keys are never pooled, shared or resold; no proxies or IP rotation.

Every fact below was read on the provider's own page on 2026-12-19 unless marked otherwise. Limits change often: the live smoke workflow (`.github/workflows/live-provider-smoke.yml`) re-checks the ones SINA uses.

## Summary table

| Provider | Modality | Free limits (as published) | Card needed | Commercial use in an app | Status in SINA |
|---|---|---|---|---|---|
| **Cloudflare Workers AI** | image (flux-1-schnell), text, STT (whisper), TTS (Deepgram Aura en/es) | 10,000 neurons/day, resets 00:00 UTC; some frontier models need a paid plan | No (Workers Free plan) | Yes (normal Cloudflare terms) | **Connected** (image primary; text/STT/TTS opt-in) |
| **Google Gemini API** | text, tool calling | Free tier; limits shown per project in AI Studio (not published as a table any more) | No | Yes, with conditions (secondary source: apps serving the EEA/UK/Switzerland must use paid services) | **Connected** (needs key) |
| **Groq** | text + tool calling (gpt-oss-20b/120b, qwen3.8-27b), STT (Whisper) | Rate-limits page (fetched 2026-12-19) lists 10 RPM / 100 RPD / 8K TPM / 200K TPD for the chat models; Whisper 10 RPM / 100 RPD / 1.8K audio-s per hour. Exact limits are on the account's Limits page. **Llama models are Enterprise-only now.** | No (card only to upgrade) | Yes: the Services Agreement lets you integrate it into your app for end users; no resale | **Connected, fixed in this PR**: default model was `llama-3.3-70b-versatile` (no longer on Free) → now `openai/gpt-oss-20b`. Agent-loop only. Needs key |
| **OpenRouter `:free` models** | text, tool calling | 20 req/min; 50 req/day (<10 credits ever bought) or 1,000/day (≥10 credits). 14 free models listed live today, all with tools | No | Not prohibited for free variants (provider terms of each model apply) | **Connected** (needs key). New: `OPENROUTER_FREE_MODEL_AUTO=true` follows the live $0 list |
| **AI Horde** | image (SD family), text (KoboldAI community models) | Free; anonymous key `0000000000` gets lowest priority; a free registered key earns kudos priority | No | Not prohibited by its Terms; generated images under each model's licence (CreativeML Open RAIL-M for SD); forbidden: crypto/NFT use and the listed abuse cases | **New adapter, off by default** (`AI_HORDE_ENABLED=true`). Last image fallback; text opt-in only |
| **Hugging Face ZeroGPU Spaces** | image (Z-Image-Turbo), 3D (TripoSR), any Gradio Space | Daily GPU quota: 2 min unauthenticated, 5 min free account, 40 min PRO; free accounts may host 2 ZeroGPU Spaces | No | Depends on each model's licence | **Connected** (opt-in, `HF_SPACE_*`) |
| **Hugging Face Inference Providers** (router) | text, image, video, STT/TTS via partner providers | **Free accounts get no monthly credits** (PRO $2/month); usage beyond needs purchased credits | Credits purchase | Paid | **Not free.** The existing `huggingface` text adapter is only free on a PRO account's included credits — keep it off on a free account |
| **Pollinations** (keyless) | text, image | Anonymous: ~1 request / 45 s per IP (as coded in SINA; pricing page moved, not re-read today) | No | Not re-verified today | **Connected** (last resort) |
| **Piper TTS** (self-hosted) | Persian TTS | Unlimited (runs in our container) | No | Voice licence caveat (see docs/TTS_PIPER.md) | **Connected** |
| GitHub Models | text | — | — | — | **Rejected: retired** on 2026-07-30 (no API any more) |
| Mistral La Plateforme | text | Free mode includes **no API usage** (requests fail with HTTP 402) | Yes (pay-as-you-go credits or a paid plan) | — | **Rejected** |
| Cohere | text, embed, rerank | Trial key 1,000 calls/month, 20 req/min | No | **No**: trial keys "are not permitted to be used for production or commercial purposes" | **Rejected** |
| SambaNova Cloud | text (gpt-oss-120b, gemma-4-31B-it) | Free tier (no payment method): 20 RPM, 20 RPD, 200K tokens/day per model | No | **No**: "All SambaCloud models are Preview models … evaluation purposes and developer experimentation only, and should not be used in production" | **Rejected** |
| NVIDIA NIM (build.nvidia.com) | text, image | Free for prototyping, ~40 RPM (rate-limit based; credits retired) | No | **No**: Trial Terms allow access "for limited trial purposes only and without use … in production" | **Rejected for production.** The repo already has an NVIDIA NIM adapter behind `NVIDIA_NIM_ENABLED` + billing-mode guard: keep it **off** in production |
| Together AI | text, image | No free trial; first purchase of at least $15 ($5 per older docs) needed before any API use | Yes | — | **Rejected** |
| Novita AI | text, image, video | Only one-off sign-up vouchers / sandbox credits; amount not published | Varies | — | **Rejected** (trial-only) |
| Cerebras | text | (checked 2026-12-14) $5 trial, card required | Yes | — | **Rejected** (unchanged) |

Video and music: no provider with a standing, commercial-OK, no-card free API was found beyond running open models on our own ZeroGPU Spaces (quota above). Cloudflare has no video model; HF Inference Providers' video/music routes are paid.

## Sources (opened 2026-12-19)
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Gemini rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- Groq rate limits: https://console.groq.com/docs/rate-limits · models: https://console.groq.com/docs/models · billing FAQ (card only to upgrade): https://console.groq.com/docs/billing-faqs · Services Agreement: https://console.groq.com/docs/legal/services-agreement (integration right quoted via search excerpt and https://console.groq.com/docs/terms-of-sale-ksa §1.3)
- OpenRouter limits: https://openrouter.ai/docs/api-reference/limits · live list: https://openrouter.ai/api/v1/models
- AI Horde API: https://aihorde.net/api/ · Terms: https://aihorde.net/api/v2/documents/terms · swagger: https://aihorde.net/api/swagger.json
- Hugging Face Inference Providers pricing: https://huggingface.co/docs/inference-providers/pricing · ZeroGPU: https://huggingface.co/docs/hub/spaces-zerogpu
- GitHub Models retirement: https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models
- Mistral usage and limits: https://docs.mistral.ai/deployment/laplateforme/tier/ (now the admin "Usage and rate limits" page)
- Cohere keys: https://docs.cohere.com/docs/rate-limits · pricing FAQ (commercial ban on trial keys): https://cohere.com/pricing
- SambaNova rate limits: https://docs.sambanova.ai/docs/en/models/rate-limits
- NVIDIA: https://docs.api.nvidia.com/nim/docs/product · Trial Terms PDF: https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf
- Together billing: https://docs.together.ai/docs/administration/billing · Novita pricing FAQ: https://novita.ai/pricing

## What changed in code (PR feat/free-providers-2026-12-19)
1. **AI Horde adapter** `backend/src/providers/aihorde/AIHordeProvider.ts` — image + (opt-in) text. Sends the `Client-Agent` header the Horde asks for, `apikey` (anonymous by default), `nsfw:false`, `censor_nsfw:true`, `shared:false`. Polls every ≥5 s, cancels its own request on timeout (default 240 s image / 180 s text), caps concurrency (`AI_HORDE_MAX_CONCURRENT=2`). Busy / 429 / no worker → `MODEL_RATE_LIMITED`, timeout → `ETIMEDOUT`, so the pools fall back. Registered after every other image route (last fallback), last in the text order, excluded from the in-app guide, and it declines coding / long text requests.
2. **Groq default model** → `openai/gpt-oss-20b` (registry, provider, 3D scene agent, `.env.example`).
3. **OpenRouter live free list** `backend/src/providers/openrouter/freeModels.ts`; with `OPENROUTER_FREE_MODEL_AUTO=true` the registry swaps a retired `:free` model for a listed one at start-up (tools-capable first). Off by default.
4. **Live smoke workflow**: Groq one tiny call (if `GROQ_API_KEY` set), AI Horde key check (if `AI_HORDE_API_KEY` set), plus two keyless probes: AI Horde heartbeat + online workers, OpenRouter $0 model count. Missing secrets are reported NOT AVAILABLE and skipped. The workflow is manual (`workflow_dispatch`) or runs on pushes to `feat/free-providers-**` that touch the smoke files.

## Test status (honest)
| Item | Result |
|---|---|
| AI Horde adapter unit tests (mocked HTTP: headers, payload, polling, timeout + cancel, 429, not-possible, concurrency cap, text trim, pool order) | PASS (10 tests in `backend/tests/free-providers-2026-12.test.ts`) |
| AI Horde live, anonymous, from the build sandbox on 2026-12-19 | heartbeat **PASS**; short text **PASS** (answered within ~98 s, community model); 512×512 image **FAIL — timed out at 95 s** in the anonymous queue. The production default timeout is 240 s; not verified live. A registered key should queue faster: not verified |
| OpenRouter keyless list probe | PASS (14 `:free` models listed, all with tools; SINA's defaults `google/gemma-4-31b-it:free` and `recursive/flint-v1.1:free` are listed) |
| Groq call with the new default model | NOT AVAILABLE here (no `GROQ_API_KEY` in this sandbox); the smoke workflow tests it once the secret exists |

## Owner action list
Secrets are created by the owner only (never in the repo). "Render" = Render → service → Environment; "GitHub" = repo Settings → Secrets and variables → Actions (used only by the smoke workflow).

| What | Where | Name | Needed? |
|---|---|---|---|
| Groq free key (console.groq.com → API Keys; no card) | Render + GitHub | `GROQ_API_KEY`, and in Render `GROQ_ENABLED=true` | Recommended: free tool-calling route for the game agent |
| AI Horde on | Render | `AI_HORDE_ENABLED=true` | Optional (slow last-resort image fallback) |
| AI Horde free registered key (aihorde.net/register) | Render + GitHub | `AI_HORDE_API_KEY` | Optional; better queue + keeps prompts out of the LAION share |
| OpenRouter auto free model | Render | `OPENROUTER_FREE_MODEL_AUTO=true` | Optional |
| OpenRouter key (already supported) | Render + GitHub | `OPENROUTER_API_KEY` | If not set yet |
| Keep NVIDIA NIM off in production | Render | `NVIDIA_NIM_ENABLED=false` (default) | Required by NVIDIA's trial terms |
| Keep the HF text router off on a free HF account | Render | leave `HUGGINGFACE_*` text unset unless on PRO | Free accounts have no included credits |

Legal note for the owner (not legal advice): several US providers' terms (e.g. AI Horde's "United States Legal Compliance" clause, and US export rules generally) exclude users located in US-embargoed countries. Check whether this affects SINA's users and hosting before relying on any one provider.

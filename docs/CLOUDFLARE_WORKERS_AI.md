# Cloudflare Workers AI provider

`backend/src/providers/cloudflare/CloudflareWorkersAIProvider.ts` adds Cloudflare Workers AI as the
**primary image provider**, with the keyless Pollinations provider as the automatic fallback. Text,
speech-to-text and text-to-speech are available as opt-in capabilities.

## Free tier and cost

- Cloudflare's free allocation is **10,000 neurons per day per account**, reset at **00:00 UTC**.
- On a free (non-Workers-Paid) account, requests over the allocation are **rejected** with error
  `3036` (HTTP 429). They are not billed.
- No model that requires a Workers Paid plan is used. The adapter refuses model overrides matching
  `kimi-k2*`, `glm-5*`, `deepseek-v4*` or `inkling` and falls back to the default model.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | _(empty)_ | 32-hex-character account id. Required. |
| `CLOUDFLARE_API_TOKEN` | _(empty)_ | API token with **Workers AI: Read** + **Workers AI: Edit**. Required. Never commit it. |
| `CLOUDFLARE_AI_ENABLED` | `true` | Set `false` to switch the provider off even when credentials are set. |
| `CLOUDFLARE_AI_TIMEOUT` | `60000` | Per-request timeout (ms). Timeouts are retryable and trigger fallback. |
| `CLOUDFLARE_AI_CAPACITY_COOLDOWN_MS` | `60000` | Cooldown after a 429 / out-of-capacity (`3040`) response. |
| `CLOUDFLARE_AI_IMAGE_MODEL` | `@cf/black-forest-labs/flux-1-schnell` | Image model. |
| `CLOUDFLARE_AI_TEXT_ENABLED` / `_MODEL` | `false` / `@cf/meta/llama-3.1-8b-instruct-fp8-fast` | Adds Cloudflare to the text Provider Pool. |
| `CLOUDFLARE_AI_STT_ENABLED` / `_MODEL` | `false` / `@cf/openai/whisper-large-v3-turbo` | Speech-to-text (`transcribeSpeech`). |
| `CLOUDFLARE_AI_TTS_ENABLED` / `_MODEL` | `false` / `@cf/deepgram/aura-1` | Text-to-speech (English only). |
| `CLOUDFLARE_AI_TRANSLATE_PERSIAN_PROMPTS` | `true` (since 2026-12-25; set `false` to opt out) | Persian image prompts are translated to English with `@cf/meta/m2m100-1.2b` (MIT) before FLUX, which is English-first. About 1 neuron per prompt (31,050 neurons per M tokens). A failed translation falls back to the original prompt; the image metadata shows `promptTranslated` and `translatedPrompt`. |
| `IMAGE_PROVIDER_FALLBACK_ORDER` | `cloudflare-workers-ai,pollinations,agnes` | Image Pool order. |

When either `CLOUDFLARE_ACCOUNT_ID` or `CLOUDFLARE_API_TOKEN` is empty the provider is not registered
and image jobs keep going directly to Pollinations, exactly as before.

## Routing

- When two or more image providers are registered, `ProviderRegistry.getAvailableProviders()` adds an
  **Image Pool** (`image-pool`, `backend/src/providers/ImageProviderPool.ts`) at the front of the list,
  so `Router.route('image_generation', …)` selects it for image jobs and game asset generation.
- The Image Pool tries providers in `IMAGE_PROVIDER_FALLBACK_ORDER` and falls back on quota
  exhaustion, rate limits, timeouts, upstream 5xx and provider misconfiguration (bad token, deprecated
  model). Only invalid input and job cancellation stop the chain. The result's
  `metadata.imagePool` records the selected provider and every attempt.
- Text: only when `CLOUDFLARE_AI_TEXT_ENABLED=true`. Cloudflare then joins the existing text Provider
  Pool, ranked by `TEXT_PROVIDER_FALLBACK_ORDER` (last by default) so it does not drain the neuron
  budget that images use.

## Quota awareness

| Cloudflare response | Adapter error | Effect |
| --- | --- | --- |
| `3036` daily free allocation used up (HTTP 429) | `QUOTA_EXCEEDED`, `statusCode 429`, `retryable:false`, `quotaExhausted:true` | Fallback; provider cools down until the next **00:00 UTC**. During the cooldown calls fail fast with no network request and `healthCheck()` returns `false`. |
| `3040` out of capacity, or any other 429 | `MODEL_RATE_LIMITED`, `statusCode 429`, `retryable:false` | Fallback; short cooldown (`CLOUDFLARE_AI_CAPACITY_COOLDOWN_MS`, default 60 s). |
| `3007`/`3008`, HTTP 408, client timeout | `ETIMEDOUT`, `retryable:true` | Fallback. |
| HTTP 5xx | `CLOUDFLARE_AI_UPSTREAM_ERROR`, `retryable:true` | Fallback. |
| HTTP 401/403 | `CLOUDFLARE_AI_AUTH_FAILED`, `retryable:false` | Image Pool falls back; text Pool keeps its existing "no fallback on auth failure" rule. |
| `5007`, `3042`, `5028` (deprecated, HTTP 410), `5035` (paid plan required), … | `CLOUDFLARE_AI_MODEL_UNAVAILABLE`, `retryable:false` | Fallback. |

`retryable:false` stops the Orchestrator from re-queuing the same job against an exhausted quota.
The cooldown is **in-memory per process**: it resets on restart and is not shared between instances.

The adapter uses `fetch` with an `AbortController` timeout. The token is sent only in the
`Authorization` header. It is never logged, and error messages are scrubbed of `Bearer …` strings.
`healthCheck()` makes no network call, so routing never spends neurons. `validateCredentials()` calls
the free model-catalog endpoint (`GET /ai/models/search?per_page=1`).

## Capabilities

| Capability | Model | Request | Output |
| --- | --- | --- | --- |
| `image_generation` | `@cf/black-forest-labs/flux-1-schnell` | `{prompt (≤2048 chars, truncated beyond), steps (1–8, default 4)}` | `data:image/jpeg;base64,…` URL (1024×1024 JPEG, ~350–470 KB in live tests) |
| `text_generation` (opt-in) | `@cf/meta/llama-3.1-8b-instruct-fp8-fast` | messages API, `max_tokens`, `temperature` | text, plus `metadata.neurons` when reported |
| `speech_to_text` (opt-in) | `@cf/openai/whisper-large-v3-turbo` | base64 audio (≤10 MB), optional `language`, `task` | transcript, language, VTT in metadata |
| `text_to_speech` (opt-in) | `@cf/deepgram/aura-1` | `{text, speaker, encoding:"mp3"}` | `data:audio/mpeg;base64,…` URL |

Notes:

- flux-1-schnell accepts only `prompt` and `steps`. `size`, `seed`, `style` and the other optional
  image parameters are ignored and listed in `metadata.ignoredParams`.
- **TTS is English only.** `@cf/myshell-ai/melotts` was deprecated by Cloudflare on 2026-11-20 and
  now returns HTTP 410. The remaining hosted TTS models are Deepgram Aura partner models: `aura-1` and
  `aura-2-en` are English, and `aura-2-es` is Spanish. **Persian (fa) is not supported.** A request with
  `language: "fa"` is rejected with `INVALID_INPUT` before any API call. Aura costs about
  US$0.015 per 1,000 characters, roughly 1,360 neurons per 1,000 characters, so it eats into the image
  budget quickly. Leave it off unless needed.
- `speech_to_text` is exposed as `IProvider.transcribeSpeech()`. No HTTP job type routes to it yet.
- Whisper is multilingual, but Persian transcription has not been tested live.
- `@cf/qwen/qwen3-30b-a3b-fp8` is also deprecated (5028), so it is not a default.

## Live verification (2026-12-06)

These results come from the real API on a free account, with the provider run from `dist/`:

| Check | Result |
| --- | --- |
| `validateCredentials()` | PASS |
| Image (flux-1-schnell, 4 steps) | PASS: 1024×1024 JPEG, ~1.9 s |
| Image Pool selects Cloudflare first | PASS |
| Text (llama-3.1-8b-instruct-fp8-fast) | PASS: ~0.3 neurons for a short reply |
| TTS (aura-1, English) | PASS: MP3 returned |
| TTS Persian | Rejected by design (unsupported) |
| STT (whisper-large-v3-turbo) on the TTS output | PASS: transcribed; the brand name "Sina AI" came back as "CNAEI" |

The quota-exhausted → Pollinations fallback is covered by mocked Jest tests. It was not triggered
live, because that would mean burning the day's allocation.

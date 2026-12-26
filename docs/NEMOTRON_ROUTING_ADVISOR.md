# Nemotron routing advisor (issue #209)

An **advisory, fail-open** step in the text Provider Pool
(`backend/src/providers/ProviderPool.ts`). For chat/text tasks it asks
OpenRouter's free decision model which already-registered, eligible **free**
route should be tried first. Everything else stays as it was: the Pool runs its
normal bounded fallback on the resulting order, and when the advisor is off or
fails, the static order (`TEXT_PROVIDER_FALLBACK_ORDER`) is used unchanged.

## Model

- `nvidia/nemotron-3.5-decision-8b:free`. Verified on 2026-12-25 at
  https://openrouter.ai/nvidia/nemotron-3.5-decision-8b:free and in
  `GET https://openrouter.ai/api/v1/models?output_modalities=decisions`
  (prompt and completion price `0`, 131K context, served by NVIDIA). The
  version without `:free` (`nvidia/nemotron-3.5-decision-8b`) is **paid**, so it
  is refused, as is any model id that does not end in `:free`.
- Called through the **Decisions API** (`POST /api/v1/decisions`, typed `choice`
  answer), not `/chat/completions`. The call goes through the existing
  OpenRouter adapter (`OpenRouterProvider.decide()`): same key, base URL and
  attribution headers.
- The OpenRouter page showed **0% availability over the last 3 days** on
  2026-12-25. This feature is fail-open, so that costs at most one short timeout per
  uncached request until the endpoint recovers.

## Behaviour

| Situation | Result |
|---|---|
| Flag off, no `OPENROUTER_API_KEY`, `OPENROUTER_ENABLED=false`, or OpenRouter not registered | Advisor not built. Routing is exactly as before |
| Coding task (`website_build`, `game_build`) | Not consulted. The coding route order is kept |
| Fewer than 2 eligible free routes | Not consulted |
| Answer is a valid `choice` on an eligible route with confidence ≥ `NEMOTRON_ROUTING_MIN_CONFIDENCE` | That route moves to the front. The others keep their static order |
| Timeout, network/5xx error, refusal, malformed answer, low confidence, or a route that is not eligible | Static order |
| 429 | Static order, plus a cooldown that honours `Retry-After` / `X-RateLimit-Reset` (default 10 min). No retry |
| 402 | Static order, plus a 1-hour cooldown. No retry |
| Daily cap reached (`NEMOTRON_ROUTING_DAILY_MAX`, UTC day) | Static order until the next UTC day |

- **Only free routes can be promoted:** gemini, nvidia-nim, openrouter,
  huggingface, cloudflare-workers-ai, ollama, opencode-free, pollinations and
  ai-horde, and only those that are registered for this request.
  `NEMOTRON_ROUTING_ALLOWED` can narrow this list but never extend it. Paid or
  paid-opt-in adapters (openai, replicate, stability, minimax, opencode-zen,
  opencode-acp) and coding-only qwen-cloud can never be chosen.
- **One dispatch per route:** the advisor only reorders. It never adds or
  duplicates a route, so each route runs at most once per user task, and
  `PROVIDER_POOL_MAX_ATTEMPTS` still applies. There is no fan-out, no key or
  account rotation, and no attempt to get around any provider's quota.
- **Quota honesty:** the advisor shares OpenRouter's free-model limits with the
  OpenRouter chat route: 20 requests/minute, and 50 requests/day for accounts
  that have bought less than 10 credits (https://openrouter.ai/docs/api-reference/limits).
  To stay within them, decisions are cached by task shape
  (`NEMOTRON_ROUTING_CACHE_MS`, default 10 min) and capped per day (default 20).
  Turning it on does not add capacity. It only changes which free route goes first.
- **Privacy:** NVIDIA logs requests to the free endpoint and asks callers not to
  send personal data. The advisor therefore sends **metadata only**: task type,
  detected language (fa/en/other), prompt-size bucket, whether a long reply is
  wanted, route names, their static rank, and how many recent failures each had.
  It never sends the prompt text.
- The decision is recorded in the result as
  `metadata.providerPool.advisor = { used, reason, choice?, confidence? }`.

## Env

| Env | Default | Meaning |
|---|---|---|
| `NEMOTRON_ROUTING_ENABLED` | `false` | `true` turns the advisor on (it also needs `OPENROUTER_API_KEY`) |
| `NEMOTRON_ROUTING_MODEL` | `nvidia/nemotron-3.5-decision-8b:free` | Must end in `:free` |
| `NEMOTRON_ROUTING_TIMEOUT_MS` | `2000` | Advisor deadline; after it, the static order is used |
| `NEMOTRON_ROUTING_MIN_CONFIDENCE` | `0.6` | Below this, the static order is used |
| `NEMOTRON_ROUTING_CACHE_MS` | `600000` | How long a decision is reused for the same task shape |
| `NEMOTRON_ROUTING_DAILY_MAX` | `20` | Advisor calls per UTC day |
| `NEMOTRON_ROUTING_ALLOWED` | *(all free routes)* | Optional comma list that narrows the free routes the advisor may promote |

Code: `backend/src/providers/openrouter/NemotronRoutingAdvisor.ts`,
`OpenRouterProvider.decide()`, `ProviderPool` (`advisedOrder`), registry wiring
(`getRoutingAdvisor()`). Tests: `backend/tests/nemotron-routing-advisor.test.ts`.

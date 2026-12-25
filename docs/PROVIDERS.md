# Text providers for website and game building

SINA builds websites (`website_build`) and Godot games (`game_build`) by asking a
text model for a plan and code. These two job types use a **coding route**; chat
and every other text job keep the normal `TEXT_PROVIDER_FALLBACK_ORDER`.

Rule for the whole platform: **free routes only by default.** A paid route exists
only behind an explicit `*_ALLOW_PAID=true` switch.

Facts below were checked on 2026-12-10.

## Coding route order

| # | Provider id | Model | Cost | On by default? |
|---|---|---|---|---|
| 0 | `minimax` | `MiniMax-M4` | **Paid** ($0.80 in / $3.10 out per 1M) | No. Only with `MINIMAX_ALLOW_PAID=true` |
| 1 | `qwen-cloud` | `qwen4-35b-a3b` | Free quota: 1M tokens, 90 days, Singapore only | Only with key + `QWEN_FREE_QUOTA_ONLY_CONFIRMED=true` |
| 2 | `huggingface` | `Qwen/Qwen4-35B-A3B` | Paid partner providers only | No. Only with `HUGGINGFACE_ALLOW_QWEN4=true` |
| 3 | `openrouter` | `recursive/flint-v1.1:free` | Free (`:free`, rate-limited) | Yes, when `OPENROUTER_API_KEY` is set |
| 4 | `gemini` | `gemini-3.5-flash-lite` | Free tier | Yes, when a Google key is set |
| 5+ | the normal chain | (Pollinations, NVIDIA NIM, …) | free | as today |

A provider that is not configured is skipped. When one answers with a quota,
rate-limit or billing error, the Pool moves on to the next one. Change the order
with `CODING_PROVIDER_ORDER`; turn the whole coding route off with
`CODING_ROUTE_ENABLED=false` (builds then use the chat order).

`qwen-cloud` and `minimax` are **coding-only**: chat never reaches them, so the
Qwen free quota is spent only on building.

## Qwen4-35B-A3B on QwenCloud (free quota)

- Model: Alibaba Qwen4-35B-A3B, Apache-2.0 open weights, released 2026-12-04
  (35B total / ~3B active MoE, 1M context; the vendor highlights frontend, 3D
  and game development). Sources: https://huggingface.co/Qwen/Qwen4-35B-A3B ,
  https://huggingface.co/blog/qwen4 , https://qwencloud.com/models/qwen4-35b-a3b
- API model id `qwen4-35b-a3b`; list price $0.06 in / $0.36 out per 1M tokens;
  free quota 1M tokens in Singapore
  (https://www.alibabacloud.com/help/en/model-studio/model-pricing).
- Free quota rules (https://docs.qwencloud.com/resources/free-quota ,
  https://www.alibabacloud.com/help/en/model-studio/new-free-quota):
  only the **Singapore** region has a free quota; ~1M tokens **per model**, valid
  90 days from activation or model release; after it is used up calls are
  **billed automatically** unless **"Free quota only"** is switched on, in which
  case the API returns `403 AllocationQuota.FreeTierOnly` instead of charging.
- Endpoint: `https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1`
  (QwenCloud). The Model Studio host `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`
  and `https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`
  are also accepted. **Any non-Singapore URL is refused** by SINA.

SINA's safety layers for this route:

1. Off unless `QWEN_API_KEY` (or `DASHSCOPE_API_KEY`) **and**
   `QWEN_FREE_QUOTA_ONLY_CONFIRMED=true` are set. `QWEN_CLOUD_ENABLED=false` is
   a kill switch (checked on every call, too).
2. Only allow-listed models (`qwen4-35b-a3b`; override `QWEN_FREE_MODELS`).
3. Thinking is off (`enable_thinking: false`) so the grant is not burned on
   reasoning tokens (`QWEN_ENABLE_THINKING=true` to change).
4. Daily token budget per UTC day: `QWEN_DAILY_TOKEN_BUDGET` (default 30000).
   A call that would go over it is skipped and the next provider is used.
5. Optional `QWEN_FREE_QUOTA_EXPIRES=YYYY-MM-DD`: no calls after that date.
6. Any quota / billing / arrears / auth reply (401, 402, 403,
   `AllocationQuota.*`, `Arrearage`, …) switches the route off until restart.

### Owner steps: get a free QwenCloud key

1. Go to https://home.qwencloud.com/ and sign up (an international account).
2. Complete the payment information when asked. QwenCloud only unlocks the free
   quota after this step. Nothing is charged while you stay inside the free quota
   and step 4 is done.
3. In the console, set the region selector (top right) to **Singapore**.
4. Open **Free Tier** (https://home.qwencloud.com/benefits), find
   `qwen4-35b-a3b`, and switch **Free quota only** ON. Wait a few minutes for it
   to take effect. Note the **Expiration** date shown there.
5. Open **API Keys** (https://home.qwencloud.com/api-keys) and create a key in
   the **Pay-As-You-Go** section (not a Token Plan `sk-sp-` key: those do not use
   the free quota). Copy it once.
6. (Recommended) Set a spending alert of $0.01 in billing.

### Owner steps: store the key

GitHub (for the live smoke test):

1. Repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Name: `QWEN_API_KEY`, value: the key. Save.
3. Actions → **Live provider smoke test** → **Run workflow**. The `qwen` row
   should say PASS (one ~30-token call).

Render (the running app):

1. Render dashboard → the SINA service → **Environment**.
2. Add `QWEN_API_KEY` = the key (secret).
3. Set `QWEN_FREE_QUOTA_ONLY_CONFIRMED` = `true` (only after step 4 above).
4. Optional: `QWEN_FREE_QUOTA_EXPIRES` = the expiry date from the console;
   `QWEN_DAILY_TOKEN_BUDGET` to pace the 1M tokens.
5. Save, which redeploys.

Never paste the key in chat, an issue, a commit, or a log.

## Qwen4 on Hugging Face (off by default)

`Qwen/Qwen4-35B-A3B` is live on the HF Inference Providers router, but only via
paid partner providers (featherless-ai, primeintellect; checked via
`https://huggingface.co/api/models/Qwen/Qwen4-35B-A3B?expand[]=inferenceProviderMapping`).
HF free accounts get **no** included credits; PRO/Team get $2/month and then
pay-as-you-go (https://huggingface.co/docs/inference-providers/pricing). So SINA
adds it to the HF allow-list only with `HUGGINGFACE_ALLOW_QWEN4=true`.

## Free coding models on OpenRouter

Checked on the OpenRouter models API (https://openrouter.ai/api/v1/models) on 2026-12-10:

- `recursive/flint-v1.1:free` — Recursive Flint 1.1, Apache-2.0 open weights
  (https://huggingface.co/RecursiveSI/flint-v1.1), $0 in/out, 262K context, live
  endpoint. **Used** as the coding model (`OPENROUTER_CODING_MODEL`).
- `baidu/ernie-5.5-flash-preview:free` — **not used**: still listed but has no
  endpoints; the free route was taken down on 2026-12-07. Only the paid
  `baidu/ernie-5.5-flash-preview` remains.
- `qwen/qwen4-35b-a3b` — **not used**: paid only, no `:free` variant.

OpenRouter free models are rate-limited (about 20 requests/minute and a small
daily cap for accounts without purchased credits); limits come back as 429 and
the Pool falls back.

### Nemotron routing advisor (optional, off by default)

With `NEMOTRON_ROUTING_ENABLED=true` and an OpenRouter key, the text Pool asks
`nvidia/nemotron-3.5-decision-8b:free` (OpenRouter Decisions API) which free
route to try first for chat/text tasks. The advisor is advisory and fail-open
(static order on any problem), it never selects paid routes, and it sends
metadata only, never the prompt. See [NEMOTRON_ROUTING_ADVISOR.md](NEMOTRON_ROUTING_ADVISOR.md).

## MiniMax M4 (paid, opt-in only)

MiniMax M4 (released 2026-12-03, 2.74T total / 66B active, 1M context,
https://github.com/MiniMax-AI/MiniMax-M4) is strong at coding, 3D and games, but
as of 2026-12-10 the **weights are not published** (repository has only a README
and tech report, no license) and the API is **paid only**: $0.80 in / $3.10 out
per 1M tokens via https://platform.minimax.io (also `minimax/minimax-m4` on
OpenRouter). There is no `:free` route.

SINA has a `minimax` adapter (OpenAI-compatible, `https://api.minimax.io/v1`,
model `MiniMax-M4`, `reasoning_effort` from `MINIMAX_REASONING_EFFORT`, default
`medium`; M4 cannot turn thinking off). It is created **only** when both
`MINIMAX_API_KEY` is set and `MINIMAX_ALLOW_PAID=true`. Then it is first choice
for website and game builds only; chat never uses it. 401/402/403/429 replies
fall back to the free chain.

### Self-host slot (future)

When MiniMax publishes M4 weights under a usable license, it can run behind any
OpenAI-compatible server (vLLM / SGLang) and be wired in with `MINIMAX_BASE_URL`
pointing at that server. This is **not free**: a 2.74T-parameter MoE needs a
multi-GPU node (many 80 GB-class GPUs even when quantized), far beyond SINA's
free hosting. Re-check the license and hardware cost before planning it.

## Environment reference

| Variable | Default | Meaning |
|---|---|---|
| `QWEN_API_KEY` / `DASHSCOPE_API_KEY` | – | QwenCloud key (secret) |
| `QWEN_FREE_QUOTA_ONLY_CONFIRMED` | `false` | Owner confirms "Free quota only" is on |
| `QWEN_CLOUD_ENABLED` | auto | `false` = kill switch |
| `QWEN_BASE_URL` | QwenCloud Singapore | Must be a Singapore endpoint |
| `QWEN_MODEL` / `QWEN_FREE_MODELS` | `qwen4-35b-a3b` | Model / allow-list |
| `QWEN_DAILY_TOKEN_BUDGET` | `30000` | Tokens per UTC day |
| `QWEN_FREE_QUOTA_EXPIRES` | – | Stop date |
| `QWEN_ENABLE_THINKING` | `false` | Reasoning tokens |
| `HUGGINGFACE_ALLOW_QWEN4` | `false` | Allow paid-provider Qwen4 on HF |
| `OPENROUTER_CODING_MODEL` | `recursive/flint-v1.1:free` | Must end in `:free` |
| `MINIMAX_ALLOW_PAID` | `false` | Paid MiniMax opt-in |
| `MINIMAX_API_KEY`, `MINIMAX_MODEL`, `MINIMAX_BASE_URL`, `MINIMAX_REASONING_EFFORT` | –, `MiniMax-M4`, `https://api.minimax.io/v1`, `medium` | MiniMax settings |
| `CODING_ROUTE_ENABLED` | `true` | Coding route on/off |
| `CODING_PROVIDER_ORDER` | `minimax,qwen-cloud,huggingface,openrouter,gemini` | Coding route head |

## Free provider check (2026-12-19)
See [FREE_PROVIDERS_2026-12.md](FREE_PROVIDERS_2026-12.md): verified free tiers, rejected providers and the owner secret list. New: AI Horde adapter (off by default, last fallback), Groq default model `openai/gpt-oss-20b`, OpenRouter live free-model list.

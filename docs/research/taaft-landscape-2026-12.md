# نقشهٔ رقبا و مسیرهای رایگان (از کاتالوگ TAAFT) — دسامبر ۲۰۲۶

## خلاصهٔ فارسی

- این گزارش با سرور عمومی MCP سایت «There's An AI For That» (TAAFT) ساخته شد: حدود ۶۱ درخواست، فقط جست‌وجوی کاتالوگ (هیچ ابزاری اجرا، اسکرپ یا دور زده نشد). سقف واقعی سرور عمومی **۳۰ درخواست در دقیقه و ۱۰۰ در روز برای هر IP** است (نه ۱۰۰۰).
- کیفیت رتبه‌بندی جست‌وجوی TAAFT برای «بزرگ‌ترین رقبا» ضعیف است (نتایج پرطرفدار اغلب ابزارهای کوچک‌اند)؛ برای همین رقبای اصلی با `lookup_tools` و `get_tool` جداگانه بررسی شدند.
- هر ادعای «رایگان» با صفحهٔ قیمت یا مجوز خود ارائه‌دهنده چک شد (جدول پایین، ستون «منبع»).
- **دو شکاف عملی که همین حالا با مسیر رایگان قانونی پیاده شد:**
  1. «پیدا کردن ابزار هوش مصنوعی برای یک کار» (TAAFT) — هم برای ایجنت‌های SINA (پریست MCP به نام `taaft`) و هم یک API.
  2. ترجمهٔ پرامپت فارسی به انگلیسی قبل از ساخت تصویر در Cloudflare (مدل `m2m100-1.2b`، حدود ۱ نورون برای هر پرامپت از سهمیهٔ رایگان ۱۰ هزار نورون در روز). مدل‌های FLUX فارسی را خوب نمی‌فهمند؛ این یعنی کاربر فارسی‌زبان تصویر مرتبط‌تری می‌گیرد.
- **بزرگ‌ترین شکاف‌های باقی‌مانده:** ویدیوی واقعی (SINA هنوز فقط استوری‌بورد دارد)، موسیقی واقعی با هوش مصنوعی (الان فقط موسیقی رویه‌ای)، صدای فارسی با مجوز تجاری روشن، و مدل سه‌بعدی بافت‌دار.
- **محدودیت مهم:** حساب رایگان Hugging Face فقط **۲ اسپیس ZeroGPU** می‌تواند میزبانی کند و هر دو جا (تصویر و سه‌بعدی) برنامه‌ریزی شده‌اند. برای موسیقی (ACE-Step، مجوز MIT) یا ویدیو (Wan 2.2، Apache-2.0) مالک باید تصمیم بگیرد کدام اسپیس جای کدام را بگیرد.

## Method

- Source: TAAFT public MCP server `https://theresanaiforthat.com/mcp/` (Streamable HTTP, no key). ~61 tool calls on 2026-12-21: `search_tools` (popular / top-rated, with and without `type=apis`) for 9 SINA areas, `lookup_tools` + `get_tool` for 12 known leaders, `search_models` / `get_model` for open models, `search_mcps`.
- TAAFT's own server instructions state the public quota: **30 tool calls/min and 100/day per client IP** (reset 00:00 UTC). The backend client added in this PR stays under it (20/min, 80/day by default).
- TAAFT lists products; it does not run them, and its own mini-tools have no API. Nothing was scraped or automated.
- Every "free" claim below was checked on the provider's own pricing, docs or licence page (column *Source*). Claims I could not verify are marked **unverified**.

## Leaders per area (from TAAFT records)

| Area | Leaders found (TAAFT slug) | Pricing model (TAAFT) | Key features (TAAFT tags/description) |
|---|---|---|---|
| Video | Runway (`runwayml`), Hailuo AI (`hailuo-ai`), Kino (`getkino`), HeyGen (`heygen`) | trial / freemium | text→video, image→video, editing suite; Kino: "AI films and commercials up to 3 minutes"; HeyGen: custom avatars, voice-over, API |
| Image | Midjourney, Ideogram (`ideogram`), fal (`fal-ai`, API) | freemium | text→image, editing, text rendering; fal = paid API marketplace |
| Music / audio | Suno (`suno`), Udio (`udio`) | freemium (Suno from $10/mo) | Suno v5.5: lyrics, start from photo/video, upload audio and transform, many versions/voices; Udio: community, remix |
| Voice / TTS (Persian) | Speechma, TTSMaker, FreeTTS, SpeechGen (web tools) | free/freemium web | `type=apis` search for Persian TTS returned **no** relevant API — no free Persian TTS API found in TAAFT |
| 3D | Meshy (`meshy`, has API) | freemium | text→3D, image→3D, PBR texturing, auto-rigging, animation presets, low-poly, GLB/FBX/USDZ/STL export, Godot/Unity/Unreal |
| Character | Scenario (`scenario`, API), VlogMe AI, LightX | freemium | custom-trained models, consistent characters, outfits, facial expressions, game-engine export |
| Game creation | Scenario, Meshy 3D Agent, SpriteGen / SpritePixel / SpriteCook (sprites), Morpheo (apps) | freemium | AI game assets and sprite sheets; few true "prompt → playable game" products listed (TAAFT's `rosebud-ai` slug is a journaling app, not Rosebud the game maker) |
| Website builder | Lovable (`lovable`), B12, Relume, Frontpage | freemium | Lovable: chat-based app building, GitHub sync, live rendering, branching, instant undo, select-and-edit, backend |
| Agents | Manus (`manus`), Genspark (`genspark`) | freemium / trial | general task agents, research, slides, video production, replay of runs |

## Free paths checked (provider's own page)

| Capability | Free path | Terms for use in a product | Source | Fit for SINA |
|---|---|---|---|---|
| Persian → English prompt translation | Cloudflare Workers AI `@cf/meta/m2m100-1.2b` | Workers Free: 10,000 neurons/day free; m2m100 = 31,050 neurons per M tokens (live test: 38 tokens = 1.18 neurons); model MIT (fairseq) | developers.cloudflare.com/workers-ai/platform/pricing/ | **Done** (companion PR, `CLOUDFLARE_TRANSLATE_PERSIAN_PROMPTS`) |
| Better image + reference editing | Cloudflare `@cf/black-forest-labs/flux-2-klein-4b` | same 10k free neurons; 26.05 neurons per output 512² tile (~104 per 1024² image) | same pricing page | small change; next |
| Music (real AI songs) | ACE-Step 1.5 on an owner ZeroGPU Space | code MIT (GitHub), weights MIT (HF tags on `ACE-Music/*`); runs in <4 GB VRAM, 10 s–10 min songs, lyrics in 50+ languages | github.com/ace-step/ACE-Step-1.5 ; huggingface.co/api/models?author=ACE-Music | needs a ZeroGPU slot |
| Music (alt.) | MusicGen | weights **CC-BY-NC-4.0** → not for a product | huggingface.co/facebook/musicgen-small | rejected |
| Video | Wan 2.2 TI2V-5B on ZeroGPU | Apache-2.0; ZeroGPU large = 48 GB; free account 5 GPU-min/day | huggingface.co/Wan-AI/Wan2.2-TI2V-5B ; hf docs spaces-zerogpu | slow, ~1 clip/day/quota; needs slot |
| Video (alt.) | LTX-2 / 2.3 | "LTX-2 Community License" (custom) — **unverified** for commercial use | huggingface.co/Lightricks/LTX-2 | owner must read licence |
| 3D (textured) | TRELLIS.2 4B | MIT | huggingface.co/microsoft/TRELLIS.2-4B | replaces TripoSR in the 3D Space later |
| English TTS | Kokoro 82M | Apache-2.0, no Persian | huggingface.co/hexgrad/Kokoro-82M | optional EN voice |
| Persian TTS (alt.) | MMS-TTS `fas` | **CC-BY-NC-4.0** → not for a product | huggingface.co/facebook/mms-tts-fas | rejected |
| GPU hosting | HF ZeroGPU Spaces | free account: max **2** ZeroGPU Spaces, 5 GPU-min/day per calling account, 2 min unauthenticated | huggingface.co/docs/hub/spaces-zerogpu | constraint |
| Catalogue | TAAFT MCP | public, no key, 30/min, 100/day per IP, read-only | TAAFT MCP `initialize` instructions | **Done** (this PR) |

## Ranked gap list (what leaders offer that SINA lacks)

| # | Gap | Leaders | SINA today | Effort | Free path |
|---|---|---|---|---|---|
| 1 | Real AI music with lyrics/vocals | Suno, Udio | procedural loops + SFX only | M | ACE-Step 1.5 (MIT) Space adapter `hf_space_music`; needs a ZeroGPU slot |
| 2 | Real text/image → video | Runway, Hailuo, Kino | storyboard frames only | L | Wan 2.2 TI2V-5B (Apache-2.0) on ZeroGPU; very limited daily quota |
| 3 | Persian prompts understood by image models | (all are EN-first) | FLUX gets raw Persian | S | **done** (companion PR): m2m100 on Cloudflare free tier |
| 4 | Textured / rigged 3D (PBR, auto-rig, FBX/USDZ) | Meshy | TripoSR vertex colours, GLB only | M–L | TRELLIS.2 (MIT); rigging: no free hosted path found |
| 5 | Consistent character across images (reference) | Scenario | none | S–M | FLUX.2 klein 4B multi-reference on Cloudflare free neurons |
| 6 | AI game assets / sprite sheets inside builds | Scenario, SpriteGen | vetted templates + procedural art | M | existing image pool + background removal (rembg MIT) |
| 7 | Website builder: GitHub export, undo history, select-and-edit | Lovable | ZIP + share link + section regenerate | M | in-house (no provider needed) |
| 8 | Persian voice with clear commercial licence | — | Piper `amir` (consent doubt) | M | none verified free; record/licence own voice later |
| 9 | Tool discovery for agents ("which AI can do X") | Manus, Genspark | none | S | **done**: TAAFT preset + `/ai-tools/find` |
| 10 | Talking avatars / lip-sync | HeyGen | none | L | no free licensed hosted path verified |

## Owner decisions / secrets

- Nothing new is required to merge. To use the new features in Render: `AI_TOOL_FINDER_ENABLED=true`; for agents also `MCP_ENABLED=true` + `MCP_PRESETS=taaft`. Persian prompt translation: `CLOUDFLARE_TRANSLATE_PERSIAN_PROMPTS=true` (uses the existing `CLOUDFLARE_API_TOKEN`).
- ZeroGPU slots: pick which two of image / 3D / music / video Spaces the free `sinasaket3535` account hosts.
- LTX-2 licence: read before any video work on it.

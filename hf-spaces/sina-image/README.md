---
title: SINA Image
emoji: 🎞️
colorFrom: yellow
colorTo: indigo
sdk: gradio
sdk_version: 5.49.1
python_version: "3.10"
app_file: app.py
license: other
license_name: sina-ai-studio-proprietary
license_link: https://github.com/sina6565/AI_Studio_AI/blob/main/LICENSE
short_description: Text to image (EN/FA) with Z-Image-Turbo — SINA AI STUDIO
models:
  - Tongyi-MAI/Z-Image-Turbo
  - facebook/m2m100_418M
  - Falconsai/nsfw_image_detection
tags:
  - text-to-image
  - persian
  - zerogpu
---

# SINA Image · تصویرساز

Part of **[SINA AI STUDIO](https://github.com/sina6565/AI_Studio_AI)** — one prompt, a whole universe.

Text → image with **Z-Image-Turbo**, on free ZeroGPU hardware. Prompts in English or Persian (فارسی).

## Models and licenses

| Role | Model | License |
|---|---|---|
| Image generation | [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) | Apache-2.0 |
| Persian → English prompt translation (CPU) | [facebook/m2m100_418M](https://huggingface.co/facebook/m2m100_418M) | MIT |
| Output safety check (CPU) | [Falconsai/nsfw_image_detection](https://huggingface.co/Falconsai/nsfw_image_detection) | Apache-2.0 |

The Space code is original SINA AI STUDIO code, © M. Safarpour, all rights reserved ([repository LICENSE](https://github.com/sina6565/AI_Studio_AI/blob/main/LICENSE)); the models keep their own licenses listed above.

## Behaviour and limits

- Steps follow the model card: default **9** (= 8 DiT forwards), guidance 0; allowed 4–12.
- Sizes: 512², 768², 1024² (default), 1152×864, 864×1152, 1280×720, 720×1280.
- Seed: `0` = random; the seed used is returned so results can be reproduced.
- Persian prompts are translated by a small model first; the translation is shown in *Notes*. It is approximate — turn translation off and write English for exact control.
- Safety: an EN/FA prompt screen blocks sexual content involving minors, pornography and gore; outputs the classifier scores as NSFW (>0.7) are blurred.
- Queue: one job at a time, up to 16 waiting. GPU window 30 s per job.
- ZeroGPU quota belongs to the **visitor**: about 2 GPU-minutes/day anonymous, 5 with a free HF login.

## API

```python
from gradio_client import Client

client = Client("sinasaket3535/sina-image")
image_path, seed, notes = client.predict(
    "a golden film reel floating in deep space, cinematic",  # prompt (EN or FA)
    "1024x1024",   # size
    9,             # steps
    0,             # seed (0 = random)
    True,          # translate Persian → English
    api_name="/generate",
)
```

```js
import { Client } from "@gradio/client";
const app = await Client.connect("sinasaket3535/sina-image");
const { data } = await app.predict("/generate", { prompt: "یک گربه نارنجی روی پشت‌بام", size: "1024x1024", steps: 9, seed: 0, translate_persian: true });
```

---
title: SINA Music
emoji: 🎵
colorFrom: purple
colorTo: yellow
sdk: gradio
sdk_version: 6.34.0
python_version: "3.10"
app_file: app.py
license: other
license_name: sina-ai-studio-proprietary
license_link: https://github.com/sina6565/AI_Studio_AI/blob/main/LICENSE
short_description: Style + lyrics to song (EN/FA) with ACE-Step 1.5 — SINA AI STUDIO
models:
  - ACE-Music/acestep-v15-xl-turbo-diffusers
tags:
  - text-to-music
  - lyrics
  - persian
  - zerogpu
---

# SINA Music · موسیقی‌ساز

Part of **[SINA AI STUDIO](https://github.com/sina6565/AI_Studio_AI)** — one prompt, a whole universe.

Style prompt + optional lyrics → song with **ACE-Step 1.5 XL Turbo**, on free ZeroGPU hardware.

## Model and licence

| Role | Model | Licence |
|---|---|---|
| Music generation | [ACE-Music/acestep-v15-xl-turbo-diffusers](https://huggingface.co/ACE-Music/acestep-v15-xl-turbo-diffusers) (Diffusers `AceStepPipeline`) | MIT; text encoder Qwen3-Embedding-0.6B Apache-2.0 |

The [ACE-Step 1.5 model card](https://huggingface.co/ACE-Music/Ace-Step1.5) states the model is MIT-licensed and that
generated music can be used for commercial purposes (trained on licensed, royalty-free and synthetic data).
The Space code is original SINA AI STUDIO code, © M. Safarpour, all rights reserved.

## Behaviour and limits

- Duration 10–60 s (ACE-Step minimum is 10 s), default 30. Output **MP3** (default) or **WAV** (16-bit), 48 kHz stereo.
- Empty lyrics → instrumental (`[Instrumental]`). Use `[verse]`, `[chorus]`, `[bridge]` tags in lyrics.
- Vocal language: `auto` detects Persian (fa) / English (en) from the lyrics, or pick one of ACE-Step's 50+ codes.
- **Persian caveat:** fa is supported, but quality is below English — pronunciation and rhyme can drift.
- Safety: EN/FA screen on prompt and lyrics. Turbo checkpoint: 8 steps, no CFG.
- Queue: one job at a time, up to 12 waiting. GPU window = 25 s + the song length (max 85 s).
- ZeroGPU quota belongs to the caller: small anonymous daily allowance, more with a free HF login.

## API

```python
from gradio_client import Client

client = Client("sinasaket3535/sina-music")
file_path, preview, seed, notes = client.predict(
    "cinematic synthwave, warm female vocal",  # prompt / style
    "[verse]\nNeon lights are calling me\n[chorus]\nRide the wave tonight",  # lyrics ("" = instrumental)
    30,        # seconds (10–60)
    "mp3",     # mp3 | wav
    0,         # seed (0 = random)
    "auto",    # vocal language
    api_name="/generate_music",
)
```

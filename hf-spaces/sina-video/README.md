---
title: SINA Video
emoji: 🎬
colorFrom: blue
colorTo: purple
sdk: gradio
sdk_version: 6.34.0
python_version: "3.10"
app_file: app.py
license: other
license_name: sina-ai-studio-proprietary
license_link: https://github.com/sina6565/AI_Studio_AI/blob/main/LICENSE
short_description: Prompt to short video with Wan 2.2 TI2V-5B — SINA AI STUDIO
models:
  - Wan-AI/Wan2.2-TI2V-5B-Diffusers
tags:
  - text-to-video
  - zerogpu
---

# SINA Video · ویدیوساز

Part of **[SINA AI STUDIO](https://github.com/sina6565/AI_Studio_AI)**. Prompt → 1–5 s MP4 with
**Wan 2.2 TI2V-5B** (Apache-2.0, commercial use allowed) on free ZeroGPU hardware.

## API (what SINA's video router calls as `sina-own-space`)

```python
from gradio_client import Client
client = Client("<account>/sina-video")
video, seed, notes = client.predict(
    "A red fox runs through fresh snow at sunrise, low tracking shot",  # prompt
    "",      # negative prompt ("" = SINA default)
    4,       # seconds (1–5)
    832, 480,  # width, height (multiples of 32, 256–1024)
    0,       # seed (0 = random)
    api_name="/generate",
)
```

Host env for SINA: `HF_VIDEO_SPACE=<account>/sina-video` and the account owner's own `HF_VIDEO_TOKEN`
(or the shared `HF_TOKEN`). See docs/VIDEO_ROUTER.md and docs/CREATION_QUALITY.md.

## Limits

- 24 fps, 4k+1 frames (Wan), 30 inference steps by default (`SINA_VIDEO_STEPS`).
- One job at a time, up to 8 waiting. GPU window 40–170 s depending on size and length.
- Hosting needs a ZeroGPU slot: a free HF account (verified email, **older than 30 days**) hosts up to 2.

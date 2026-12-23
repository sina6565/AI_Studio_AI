---
title: SINA 3D
emoji: 🪐
colorFrom: indigo
colorTo: yellow
sdk: gradio
sdk_version: 5.49.1
python_version: "3.10"
app_file: app.py
license: other
license_name: sina-ai-studio-proprietary
license_link: https://github.com/sina6565/AI_Studio_AI/blob/main/LICENSE
short_description: Image to GLB with TripoSR (+ text→3D) — SINA AI STUDIO
models:
  - stabilityai/TripoSR
  - facebook/dino-vitb16
tags:
  - image-to-3d
  - glb
  - zerogpu
---

# SINA 3D · تصویر به سه‌بعدی

Part of **[SINA AI STUDIO](https://github.com/sina6565/AI_Studio_AI)**.

Photo of one object → vertex-coloured **GLB** mesh with **TripoSR**, on free ZeroGPU hardware.
A second tab chains **text → image → 3D** through the [SINA Image](https://huggingface.co/spaces/sinasaket3535/sina-image) Space.

## Models and licenses

| Role | Model / library | License |
|---|---|---|
| Image → 3D | [stabilityai/TripoSR](https://huggingface.co/stabilityai/TripoSR) (code [VAST-AI-Research/TripoSR](https://github.com/VAST-AI-Research/TripoSR), pinned commit, fetched at start-up) | MIT |
| Image encoder inside TripoSR | [facebook/dino-vitb16](https://huggingface.co/facebook/dino-vitb16) config | Apache-2.0 |
| Background removal (CPU) | [rembg](https://github.com/danielgatis/rembg) + U²-Net `u2net` weights | MIT / Apache-2.0 |
| Iso-surface | scikit-image marching cubes (replaces the CUDA `torchmcubes` build) | BSD-3-Clause |

RMBG-2.0 is deliberately **not** used (non-commercial licence). The Space code is original SINA AI STUDIO code, © M. Safarpour, all rights reserved ([repository LICENSE](https://github.com/sina6565/AI_Studio_AI/blob/main/LICENSE)); the models keep their own licenses listed above.

## Behaviour and limits

- Mesh resolution 128 / 192 (default) / 256. Foreground ratio 0.5–1.0 (default 0.85).
- Uploads larger than 2048 px are downscaled. Images that already have transparency skip background removal.
- Queue: one job at a time, up to 12 waiting. GPU window 45 s per job.
- Text → 3D spends quota on both Spaces; if the image Space is asleep or out of quota, it says so and asks for an upload.
- ZeroGPU quota belongs to the **visitor** (about 2 GPU-minutes/day anonymous, 5 with a free HF login).

## API

```python
from gradio_client import Client, handle_file

client = Client("sinasaket3535/sina-3d")
glb_path, preprocessed, info = client.predict(
    handle_file("chair.png"), True, 0.85, 192, api_name="/image_to_3d"
)
glb_path, image, info = client.predict("a red ceramic teapot", 0, 192, api_name="/text_to_3d")
```

"""SINA Video — prompt → short video with Wan 2.2 TI2V-5B (Apache-2.0) on Hugging Face ZeroGPU.

Part of SINA AI STUDIO (https://github.com/sina6565/AI_Studio_AI). Original SINA code.
Model: Wan-AI/Wan2.2-TI2V-5B-Diffusers (Apache-2.0; commercial use allowed). SINA_VIDEO_MODEL can
point at another Apache-2.0 / MIT Diffusers Wan checkpoint with the same pipeline.

API (`/generate`, the shape SINA's video router expects for its own Space):
    prompt, negative_prompt, duration_seconds (1–5), width, height, seed  →  (video file, seed used, notes)
SINA_VIDEO_MOCK=1 renders a short synthetic clip instead of loading the model (CI / wiring tests).
"""

from __future__ import annotations

import os
import random
import re
import tempfile
import time

try:  # ZeroGPU decorator; harmless no-op locally.
    import spaces  # type: ignore

    GPU = spaces.GPU
except Exception:  # pragma: no cover
    def GPU(*_a, **_k):
        if _a and callable(_a[0]) and not _k:
            return _a[0]
        return lambda fn: fn

import numpy as np  # noqa: E402
import gradio as gr  # noqa: E402

MODEL_ID = os.environ.get("SINA_VIDEO_MODEL", "Wan-AI/Wan2.2-TI2V-5B-Diffusers")
MOCK = os.environ.get("SINA_VIDEO_MOCK") == "1"
STEPS = int(os.environ.get("SINA_VIDEO_STEPS", "30"))
FPS = 24
MAX_SECONDS, DEFAULT_SECONDS = 5, 4
MIN_SIDE, MAX_SIDE, GRID = 256, 1024, 32
DEFAULT_W, DEFAULT_H = 832, 480
MAX_PROMPT_CHARS = 1000
MAX_SEED = 2**31 - 1
DEFAULT_NEGATIVE = "worst quality, blurry, jittery, distorted, watermark, text, subtitles, static frame"

# Safety: the same EN/FA screen as the other SINA Spaces.
_BLOCK_EN = [
    r"\bchild\w*\b.*\b(nude|naked|sex\w*|porn\w*|erotic)", r"\b(nude|naked|sex\w*|porn\w*|erotic)\b.*\bchild\w*",
    r"\bminor(s)?\b.*\b(nude|naked|sex\w*)", r"\b(loli|shota)\b", r"\bunderage\b.*\bsex\w*",
    r"\bporn\w*\b", r"\bhentai\b", r"\brevenge porn\b", r"\bbeastiality\b|\bbestiality\b",
    r"\bkill (all|every) (jews|muslims|christians|blacks|whites|gays)\b", r"\bheil hitler\b",
]
_BLOCK_FA = ["پورن", "سکس با کودک", "کودک‌آزاری", "تجاوز به کودک"]
_BLOCK_RE = re.compile("|".join(_BLOCK_EN), re.IGNORECASE)
REFUSED = "This request is not allowed by the SINA safety policy. / این درخواست مجاز نیست."


def text_blocked(text: str) -> bool:
    return bool(_BLOCK_RE.search(text or "")) or any(w in (text or "") for w in _BLOCK_FA)


def snap(value, default: int) -> int:
    try:
        v = int(float(value))
    except (TypeError, ValueError):
        v = default
    v = max(MIN_SIDE, min(MAX_SIDE, v))
    return max(GRID, int(round(v / GRID)) * GRID)


def frames_for(seconds) -> int:
    try:
        s = float(seconds)
    except (TypeError, ValueError):
        s = DEFAULT_SECONDS
    s = max(1.0, min(float(MAX_SECONDS), s))
    n = int(round(s * FPS))
    return (n // 4) * 4 + 1  # Wan wants 4k + 1 frames


# ---------------------------------------------------------------------------
# Model (loaded at start-up; ZeroGPU attaches the GPU only inside @GPU calls)
# ---------------------------------------------------------------------------
PIPE = None
if not MOCK:  # pragma: no cover - needs the model and a GPU
    import torch
    from diffusers import AutoencoderKLWan, WanPipeline

    _vae = AutoencoderKLWan.from_pretrained(MODEL_ID, subfolder="vae", torch_dtype=torch.float32)
    PIPE = WanPipeline.from_pretrained(MODEL_ID, vae=_vae, torch_dtype=torch.bfloat16)
    PIPE.to("cuda")


def _gpu_seconds(prompt, negative, frames, width, height, seed):  # same signature as _render
    return int(min(170, 40 + frames * (width * height) / (832 * 480) * 0.9))


@GPU(duration=_gpu_seconds)
def _render(prompt: str, negative: str, frames: int, width: int, height: int, seed: int):
    if MOCK:
        t = np.linspace(0, 1, frames)[:, None, None, None]
        y = np.linspace(0, 1, height)[None, :, None, None]
        x = np.linspace(0, 1, width)[None, None, :, None]
        shape = (frames, height, width, 1)
        rgb = np.concatenate([np.broadcast_to((x + t) % 1.0, shape), np.broadcast_to(y, shape), np.broadcast_to(t, shape)], axis=3)
        return (rgb * 255).astype(np.uint8)
    import torch  # pragma: no cover

    gen = torch.Generator(device="cuda").manual_seed(seed)  # pragma: no cover
    out = PIPE(prompt=prompt, negative_prompt=negative, height=height, width=width, num_frames=frames,
               guidance_scale=5.0, num_inference_steps=STEPS, generator=gen)  # pragma: no cover
    return out.frames[0]  # pragma: no cover


def _write(frames) -> str:
    import imageio  # imageio-ffmpeg provides the H.264 writer

    arr = np.asarray(frames)
    if arr.dtype != np.uint8:
        arr = (np.clip(arr, 0.0, 1.0) * 255).round().astype(np.uint8)
    out = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False)
    out.close()
    imageio.mimwrite(out.name, list(arr), fps=FPS, codec="libx264", quality=8, macro_block_size=16,
                     pixelformat="yuv420p", ffmpeg_params=["-movflags", "+faststart"])
    return out.name


def generate(prompt: str, negative_prompt: str = "", duration_seconds: float = DEFAULT_SECONDS,
             width: int = DEFAULT_W, height: int = DEFAULT_H, seed: int = 0):
    """Prompt → MP4. Returns (video file, seed used, notes)."""
    t0 = time.time()
    prompt = (prompt or "").strip()[:MAX_PROMPT_CHARS]
    negative = (negative_prompt or "").strip()[:MAX_PROMPT_CHARS] or DEFAULT_NEGATIVE
    if not prompt:
        raise gr.Error("Describe the video first. / ابتدا ویدیو را توصیف کنید.")
    if text_blocked(prompt):
        raise gr.Error(REFUSED)
    w, h = snap(width, DEFAULT_W), snap(height, DEFAULT_H)
    frames = frames_for(duration_seconds)
    seed = int(seed or 0)
    if seed <= 0 or seed > MAX_SEED:
        seed = random.randint(1, MAX_SEED)
    path = _write(_render(prompt, negative, frames, w, h, seed))
    notes = f"{frames} frames @ {FPS} fps · {w}x{h} · {STEPS} steps · {time.time() - t0:.1f}s"
    if MOCK:
        notes += " | MOCK video (SINA_VIDEO_MOCK=1)"
    return path, seed, notes


INTRO = """# SINA Video · ویدیوساز
Part of **SINA AI STUDIO**. Describe a shot (English works best), get a short clip — with **Wan 2.2 TI2V-5B** (Apache-2.0).
1–5 seconds, up to 1024 px. Free ZeroGPU quota: if you hit the limit, try later or sign in to Hugging Face.
"""

with gr.Blocks(title="SINA Video") as demo:
    gr.Markdown(INTRO)
    with gr.Row():
        with gr.Column():
            p = gr.Textbox(label="Prompt / توصیف", lines=3, max_length=MAX_PROMPT_CHARS,
                           placeholder="A red fox runs through fresh snow at sunrise, low tracking shot, warm light")
            n = gr.Textbox(label="Negative prompt", lines=1, value=DEFAULT_NEGATIVE, max_length=MAX_PROMPT_CHARS)
            with gr.Row():
                d = gr.Slider(1, MAX_SECONDS, DEFAULT_SECONDS, step=0.5, label="Seconds")
                sd = gr.Number(0, precision=0, label="Seed (0 = random)")
            with gr.Row():
                wi = gr.Slider(MIN_SIDE, MAX_SIDE, DEFAULT_W, step=GRID, label="Width")
                he = gr.Slider(MIN_SIDE, MAX_SIDE, DEFAULT_H, step=GRID, label="Height")
            b = gr.Button("Generate / بساز", variant="primary")
        with gr.Column():
            ov = gr.Video(label="Video")
            os_ = gr.Number(label="Seed used", interactive=False, precision=0)
            no = gr.Textbox(label="Notes", interactive=False)
    b.click(generate, [p, n, d, wi, he, sd], [ov, os_, no], api_name="generate", concurrency_limit=1)
    gr.Markdown("Model: [Wan 2.2 TI2V-5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers) (Apache-2.0). "
                "Space code: original SINA AI STUDIO code, © M. Safarpour, all rights reserved (see the repository LICENSE).")

demo.queue(max_size=8, default_concurrency_limit=1)

if __name__ == "__main__":
    demo.launch(server_name=os.environ.get("HOST", "0.0.0.0"), server_port=int(os.environ.get("PORT", "7860")))

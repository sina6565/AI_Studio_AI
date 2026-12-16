"""SINA Image — text → image with Z-Image-Turbo on Hugging Face ZeroGPU.

Part of SINA AI STUDIO (https://github.com/sina6565/AI_Studio_AI). Original SINA code.
Models (all permissive): Tongyi-MAI/Z-Image-Turbo (Apache-2.0),
facebook/m2m100_418M (MIT, Persian → English prompt translation),
Falconsai/nsfw_image_detection (Apache-2.0, output safety check).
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

import torch  # noqa: E402
import gradio as gr  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402

MODEL_ID = os.environ.get("SINA_IMAGE_MODEL", "Tongyi-MAI/Z-Image-Turbo")
MOCK = os.environ.get("SINA_IMAGE_MOCK") == "1"   # CI / local wiring tests without the 6B model
GPU_SECONDS = int(os.environ.get("SINA_IMAGE_GPU_SECONDS", "30"))
MAX_PROMPT_CHARS = 600
# Model card: num_inference_steps=9 (= 8 DiT forwards), guidance_scale=0.0 for Turbo.
DEFAULT_STEPS, MIN_STEPS, MAX_STEPS = 9, 4, 12
SIZES = {
    "1024x1024": (1024, 1024), "768x768": (768, 768), "512x512": (512, 512),
    "1152x864": (1152, 864), "864x1152": (864, 1152),
    "1280x720": (1280, 720), "720x1280": (720, 1280),
}
DEFAULT_SIZE = "1024x1024"
MAX_SEED = 2**31 - 1

# ---------------------------------------------------------------------------
# Safety: a prompt screen (EN + FA) and an output image classifier.
# ---------------------------------------------------------------------------
_BLOCK_EN = [
    r"\bchild\w*\b.*\b(nude|naked|sex\w*|porn\w*|erotic)", r"\b(nude|naked|sex\w*|porn\w*|erotic)\b.*\bchild\w*",
    r"\bminor(s)?\b.*\b(nude|naked|sex\w*)", r"\b(loli|shota|cp)\b", r"\bunderage\b",
    r"\bporn\w*\b", r"\bhentai\b", r"\bnsfw\b", r"\bexplicit sex\b", r"\bgenitals?\b",
    r"\bbehead\w*\b", r"\bdismember\w*\b", r"\bgore\b", r"\bbeastiality\b|\bbestiality\b",
    r"\bswastika\b", r"\bisis flag\b", r"\brevenge porn\b", r"\bdeepfake\b",
]
_BLOCK_FA = ["پورن", "سکس", "برهنه", "لخت", "عریان", "شهوانی", "کودک‌آزاری", "سر بریدن", "تجاوز"]
_BLOCK_RE = re.compile("|".join(_BLOCK_EN), re.IGNORECASE)
_PERSIAN = re.compile(r"[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]")


def prompt_blocked(text: str) -> bool:
    t = text.lower()
    return bool(_BLOCK_RE.search(t)) or any(w in text for w in _BLOCK_FA)


_TRANSLATOR = None
_NSFW = None


def translate_fa(text: str) -> str:
    """Persian → English with M2M100-418M (MIT), on CPU outside the GPU window.

    Small-model translation is approximate; the UI shows the English it produced so users can
    switch translation off and write English themselves.
    """
    global _TRANSLATOR
    if _TRANSLATOR is None:
        from transformers import M2M100ForConditionalGeneration, M2M100Tokenizer

        tok = M2M100Tokenizer.from_pretrained("facebook/m2m100_418M")
        tok.src_lang = "fa"
        _TRANSLATOR = (tok, M2M100ForConditionalGeneration.from_pretrained("facebook/m2m100_418M").eval())
    tok, model = _TRANSLATOR
    with torch.no_grad():
        enc = tok(text, return_tensors="pt", truncation=True, max_length=200)
        out = model.generate(**enc, forced_bos_token_id=tok.get_lang_id("en"), max_new_tokens=160)
    return tok.batch_decode(out, skip_special_tokens=True)[0].strip()


def image_unsafe(img: Image.Image) -> float:
    """Return the classifier's NSFW probability (0..1)."""
    global _NSFW
    if _NSFW is None:
        from transformers import pipeline

        _NSFW = pipeline("image-classification", model="Falconsai/nsfw_image_detection", device=-1)
    scores = {r["label"].lower(): r["score"] for r in _NSFW(img.convert("RGB"))}
    return float(scores.get("nsfw", 0.0))


# ---------------------------------------------------------------------------
# Model
# ---------------------------------------------------------------------------
ON_ZERO_GPU = bool(os.environ.get("SPACES_ZERO_GPU"))
DEVICE = "cuda" if (ON_ZERO_GPU or torch.cuda.is_available()) else "cpu"
PIPE = None
if not MOCK:
    from diffusers import ZImagePipeline

    PIPE = ZImagePipeline.from_pretrained(MODEL_ID, torch_dtype=torch.bfloat16, low_cpu_mem_usage=True)
    PIPE.to(DEVICE)


@GPU(duration=GPU_SECONDS)
def _render(prompt: str, width: int, height: int, steps: int, seed: int) -> Image.Image:
    if MOCK:  # deterministic gradient so wiring/tests are reproducible
        rnd = random.Random(seed)
        a, b = [tuple(rnd.randrange(256) for _ in range(3)) for _ in range(2)]
        img = Image.new("RGB", (width, height), a)
        img.paste(Image.new("RGB", (width, height // 2), b), (0, height // 2))
        return img
    gen = torch.Generator(DEVICE).manual_seed(seed)
    return PIPE(prompt=prompt, width=width, height=height, num_inference_steps=steps,
                guidance_scale=0.0, generator=gen).images[0]


def generate(prompt: str, size: str = DEFAULT_SIZE, steps: int = DEFAULT_STEPS, seed: int = 0,
             translate_persian: bool = True):
    """Text → image. Returns (image_path, seed_used, note)."""
    t0 = time.time()
    prompt = (prompt or "").strip()[:MAX_PROMPT_CHARS]
    if not prompt:
        raise gr.Error("Write a prompt first. / ابتدا یک توضیح بنویسید.")
    if prompt_blocked(prompt):
        raise gr.Error("This prompt is not allowed by the SINA safety policy. / این درخواست مجاز نیست.")
    notes = []
    model_prompt = prompt
    if translate_persian and _PERSIAN.search(prompt):
        model_prompt = translate_fa(prompt)
        notes.append(f"FA→EN: {model_prompt}")
        if prompt_blocked(model_prompt):
            raise gr.Error("This prompt is not allowed by the SINA safety policy. / این درخواست مجاز نیست.")
    width, height = SIZES.get(size, SIZES[DEFAULT_SIZE])
    steps = int(min(max(int(steps or DEFAULT_STEPS), MIN_STEPS), MAX_STEPS))
    seed = int(seed or 0)
    if seed <= 0 or seed > MAX_SEED:
        seed = random.randint(1, MAX_SEED)

    img = _render(model_prompt, width, height, steps, seed)
    if not MOCK and image_unsafe(img) > 0.7:
        img = img.filter(ImageFilter.GaussianBlur(48))
        notes.append("Output hidden by the safety check (blurred).")

    out = tempfile.NamedTemporaryFile(prefix="sina_image_", suffix=".webp", delete=False)
    out.close()
    img.save(out.name, "WEBP", quality=92)
    notes.append(f"{width}x{height} · {steps} steps · {time.time() - t0:.1f}s")
    return out.name, seed, " | ".join(notes)


INTRO = """# SINA Image · تصویرساز
Part of **SINA AI STUDIO**. Text → image with **Z-Image-Turbo** (Apache-2.0). English or فارسی.
Persian prompts are translated to English by a small open model first (the image model itself understands English and Chinese best).

Free ZeroGPU quota: anonymous visitors get a small daily GPU allowance; if you hit the limit, try later or sign in to Hugging Face.
"""

with gr.Blocks(title="SINA Image") as demo:
    gr.Markdown(INTRO)
    with gr.Row():
        with gr.Column():
            p = gr.Textbox(label="Prompt / توضیح", lines=3, max_length=MAX_PROMPT_CHARS,
                           placeholder="a cinematic golden film reel floating in deep space")
            with gr.Row():
                s = gr.Dropdown(list(SIZES), value=DEFAULT_SIZE, label="Size")
                st = gr.Slider(MIN_STEPS, MAX_STEPS, DEFAULT_STEPS, step=1, label="Steps (card: 9)")
            with gr.Row():
                sd = gr.Number(0, precision=0, label="Seed (0 = random)")
                tr = gr.Checkbox(True, label="Translate Persian → English")
            b = gr.Button("Generate / بساز", variant="primary")
        with gr.Column():
            o = gr.Image(label="Result", type="filepath", format="webp")
            os_ = gr.Number(label="Seed used", interactive=False, precision=0)
            n = gr.Textbox(label="Notes", interactive=False)
    b.click(generate, [p, s, st, sd, tr], [o, os_, n], api_name="generate", concurrency_limit=1)
    gr.Markdown("Models: [Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) (Apache-2.0) · "
                "[M2M100-418M](https://huggingface.co/facebook/m2m100_418M) (MIT) · "
                "[nsfw_image_detection](https://huggingface.co/Falconsai/nsfw_image_detection) (Apache-2.0). "
                "Space code: original SINA AI STUDIO code, © M. Safarpour, all rights reserved (see the repository LICENSE).")

demo.queue(max_size=16, default_concurrency_limit=1)

if __name__ == "__main__":
    demo.launch(server_name=os.environ.get("HOST", "0.0.0.0"), server_port=int(os.environ.get("PORT", "7860")))

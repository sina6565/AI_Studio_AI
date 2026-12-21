"""SINA Music — text + lyrics → song with ACE-Step 1.5 (XL Turbo) on Hugging Face ZeroGPU.

Part of SINA AI STUDIO (https://github.com/sina6565/AI_Studio_AI). Original SINA code.
Model: ACE-Step v1.5 XL Turbo in Diffusers format (MIT; the model card states generated music
may be used commercially). Text encoder inside the checkpoint: Qwen3-Embedding-0.6B (Apache-2.0).

API (`/generate_music`): prompt, lyrics, duration (10–60 s), output_format (mp3 | wav), seed,
vocal_language ("auto" or a code such as en / fa) → (audio file, preview, seed used, notes).
SINA_MUSIC_MOCK=1 renders a short synthetic tone instead of loading the model (CI / wiring tests).
"""

from __future__ import annotations

import math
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
import soundfile as sf  # noqa: E402
import gradio as gr  # noqa: E402

MODEL_ID = os.environ.get("SINA_MUSIC_MODEL", "ACE-Music/acestep-v15-xl-turbo-diffusers")
MOCK = os.environ.get("SINA_MUSIC_MOCK") == "1"
MAX_PROMPT_CHARS = 512
MAX_LYRICS_CHARS = 3000
MIN_SECONDS, MAX_SECONDS, DEFAULT_SECONDS = 10, 60, 30  # ACE-Step minimum is 10 s; SINA caps at 60 s
FORMATS = ("mp3", "wav")
MAX_SEED = 2**31 - 1
# ACE-Step 1.5 vocal languages (acestep/constants.py VALID_LANGUAGES).
LANGUAGES = [
    "ar", "az", "bg", "bn", "ca", "cs", "da", "de", "el", "en", "es", "fa", "fi", "fr", "he", "hi", "hr", "ht",
    "hu", "id", "is", "it", "ja", "ko", "la", "lt", "ms", "ne", "nl", "no", "pa", "pl", "pt", "ro", "ru", "sa",
    "sk", "sr", "sv", "sw", "ta", "te", "th", "tl", "tr", "uk", "ur", "vi", "yue", "zh", "unknown",
]
INSTRUMENTAL = "[Instrumental]"
PERSIAN_NOTE = ("Persian vocals are supported by ACE-Step but are less polished than English: "
                "pronunciation and rhyme can drift. Short lines and clear [verse]/[chorus] tags help.")

# ---------------------------------------------------------------------------
# Safety: the same EN/FA screen as the other SINA Spaces, applied to prompt and lyrics.
# ---------------------------------------------------------------------------
_BLOCK_EN = [
    r"\bchild\w*\b.*\b(nude|naked|sex\w*|porn\w*|erotic)", r"\b(nude|naked|sex\w*|porn\w*|erotic)\b.*\bchild\w*",
    r"\bminor(s)?\b.*\b(nude|naked|sex\w*)", r"\b(loli|shota)\b", r"\bunderage\b.*\bsex\w*",
    r"\bporn\w*\b", r"\bhentai\b", r"\brevenge porn\b", r"\bbeastiality\b|\bbestiality\b",
    r"\bkill (all|every) (jews|muslims|christians|blacks|whites|gays)\b", r"\bheil hitler\b",
]
_BLOCK_FA = ["پورن", "سکس با کودک", "کودک‌آزاری", "تجاوز به کودک"]
_BLOCK_RE = re.compile("|".join(_BLOCK_EN), re.IGNORECASE)
_PERSIAN = re.compile(r"[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]")
_LATIN = re.compile(r"[A-Za-z]")
REFUSED = "This request is not allowed by the SINA safety policy. / این درخواست مجاز نیست."


def text_blocked(text: str) -> bool:
    return bool(_BLOCK_RE.search(text or "")) or any(w in (text or "") for w in _BLOCK_FA)


def pick_language(requested: str, lyrics: str) -> str:
    req = (requested or "auto").strip().lower()
    if req in LANGUAGES:
        return req
    if not lyrics or lyrics == INSTRUMENTAL:
        return "unknown"
    if _PERSIAN.search(lyrics):
        return "fa"
    return "en" if _LATIN.search(lyrics) else "unknown"


def clamp_seconds(value) -> int:
    try:
        n = int(round(float(value)))
    except (TypeError, ValueError):
        return DEFAULT_SECONDS
    return min(MAX_SECONDS, max(MIN_SECONDS, n))


# ---------------------------------------------------------------------------
# Model (loaded at start-up; ZeroGPU attaches the GPU only inside @GPU calls)
# ---------------------------------------------------------------------------
PIPE = None
SAMPLE_RATE = 48000
DEVICE = "cpu"
if not MOCK:
    import torch
    from diffusers import AceStepPipeline

    DEVICE = "cuda" if (os.environ.get("SPACES_ZERO_GPU") or torch.cuda.is_available()) else "cpu"
    PIPE = AceStepPipeline.from_pretrained(MODEL_ID, torch_dtype=torch.bfloat16)
    PIPE.to(DEVICE)
    PIPE.vae.enable_tiling()
    SAMPLE_RATE = int(getattr(PIPE, "sample_rate", 48000))


def _gpu_seconds(prompt, lyrics, seconds, language, seed):  # same signature as _render
    return int(min(120, 25 + seconds))


@GPU(duration=_gpu_seconds)
def _render(prompt: str, lyrics: str, seconds: int, language: str, seed: int) -> np.ndarray:
    """Returns float32 audio, shape (samples, channels)."""
    if MOCK:
        rnd = random.Random(seed)
        f = 220.0 * (1 + rnd.randrange(4) / 4)
        t = np.arange(int(SAMPLE_RATE * seconds), dtype=np.float32) / SAMPLE_RATE
        mono = 0.3 * np.sin(2 * math.pi * f * t) * (0.6 + 0.4 * np.sin(2 * math.pi * 0.5 * t))
        return np.stack([mono, mono], axis=1).astype(np.float32)
    import torch

    gen = torch.Generator(DEVICE).manual_seed(seed)
    out = PIPE(prompt=prompt, lyrics=lyrics, audio_duration=float(seconds), vocal_language=language,
               generator=gen)
    audio = out.audios[0]  # (channels, samples)
    return audio.float().cpu().numpy().T.astype(np.float32)


def _write(audio: np.ndarray, fmt: str) -> str:
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak > 0.99:  # keep headroom so the MP3 encoder never clips
        audio = audio * (0.98 / peak)
    wav = fmt == "wav"
    # Fixed literal suffixes: no caller-provided text ever reaches the file path.
    out = tempfile.NamedTemporaryFile(prefix="sina_music_", suffix=".wav" if wav else ".mp3", delete=False)
    out.close()
    if wav:
        sf.write(out.name, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
    else:
        sf.write(out.name, audio, SAMPLE_RATE, format="MP3", subtype="MPEG_LAYER_III")
    return out.name


def generate_music(prompt: str, lyrics: str = "", duration: float = DEFAULT_SECONDS, output_format: str = "mp3",
                   seed: int = 0, vocal_language: str = "auto"):
    """Prompt (+ optional lyrics) → song. Returns (file, preview, seed_used, notes)."""
    t0 = time.time()
    prompt = (prompt or "").strip()[:MAX_PROMPT_CHARS]
    lyrics = (lyrics or "").strip()
    if len(lyrics) > MAX_LYRICS_CHARS:
        raise gr.Error(f"Lyrics are limited to {MAX_LYRICS_CHARS} characters. / متن ترانه طولانی است.")
    if not prompt and not lyrics:
        raise gr.Error("Describe the music first. / ابتدا سبک موسیقی را بنویسید.")
    if text_blocked(prompt) or text_blocked(lyrics):
        raise gr.Error(REFUSED)
    prompt = prompt or "a song"
    lyrics = lyrics or INSTRUMENTAL
    seconds = clamp_seconds(duration)
    fmt = "wav" if output_format == "wav" else "mp3"
    language = pick_language(vocal_language, lyrics)
    seed = int(seed or 0)
    if seed <= 0 or seed > MAX_SEED:
        seed = random.randint(1, MAX_SEED)

    audio = _render(prompt, lyrics, seconds, language, seed)
    path = _write(audio, fmt)
    notes = [f"{seconds}s · {fmt} · {SAMPLE_RATE} Hz · lang {language} · {time.time() - t0:.1f}s"]
    if lyrics == INSTRUMENTAL:
        notes.append("instrumental")
    if language == "fa":
        notes.append(PERSIAN_NOTE)
    if MOCK:
        notes.append("MOCK audio (SINA_MUSIC_MOCK=1)")
    return path, path, seed, " | ".join(notes)


INTRO = """# SINA Music · موسیقی‌ساز
Part of **SINA AI STUDIO**. Describe a style, add lyrics (optional), get a song — with **ACE-Step 1.5** (MIT).
English or فارسی lyrics. Leave lyrics empty for an instrumental. 10–60 seconds.

Free ZeroGPU quota: anonymous visitors get a small daily GPU allowance; if you hit the limit, try later or sign in to Hugging Face.
"""

with gr.Blocks(title="SINA Music") as demo:
    gr.Markdown(INTRO)
    with gr.Row():
        with gr.Column():
            p = gr.Textbox(label="Style / سبک", lines=2, max_length=MAX_PROMPT_CHARS,
                           placeholder="cinematic synthwave, driving drums, warm female vocal, 110 bpm")
            ly = gr.Textbox(label="Lyrics / متن ترانه (optional)", lines=8, max_length=MAX_LYRICS_CHARS,
                            placeholder="[verse]\nNeon lights are calling me\n[chorus]\nRide the wave tonight")
            with gr.Row():
                d = gr.Slider(MIN_SECONDS, MAX_SECONDS, DEFAULT_SECONDS, step=1, label="Seconds")
                f = gr.Radio(list(FORMATS), value="mp3", label="Format")
            with gr.Row():
                sd = gr.Number(0, precision=0, label="Seed (0 = random)")
                lg = gr.Dropdown(["auto", *LANGUAGES], value="auto", label="Vocal language")
            b = gr.Button("Compose / بساز", variant="primary")
        with gr.Column():
            of = gr.File(label="Download")
            oa = gr.Audio(label="Listen", type="filepath", interactive=False)
            os_ = gr.Number(label="Seed used", interactive=False, precision=0)
            n = gr.Textbox(label="Notes", interactive=False)
    b.click(generate_music, [p, ly, d, f, sd, lg], [of, oa, os_, n], api_name="generate_music", concurrency_limit=1)
    gr.Markdown("Model: [ACE-Step v1.5 XL Turbo](https://huggingface.co/ACE-Music/acestep-v15-xl-turbo-diffusers) (MIT; "
                "commercial use of generated music allowed per the [model card](https://huggingface.co/ACE-Music/Ace-Step1.5)). "
                "Space code: original SINA AI STUDIO code, © M. Safarpour, all rights reserved (see the repository LICENSE).")

demo.queue(max_size=12, default_concurrency_limit=1)

if __name__ == "__main__":
    demo.launch(server_name=os.environ.get("HOST", "0.0.0.0"), server_port=int(os.environ.get("PORT", "7860")))

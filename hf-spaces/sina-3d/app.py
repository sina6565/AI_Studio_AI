"""SINA 3D — image → GLB (and optional text → image → GLB) on Hugging Face ZeroGPU.

Part of SINA AI STUDIO (https://github.com/sina6565/AI_Studio_AI).
Original SINA code. Model: TripoSR (MIT, Tripo AI & Stability AI), used as a library.
Background removal: rembg (MIT) with the U^2-Net "u2net" ONNX weights (Apache-2.0).
"""

from __future__ import annotations

import io
import os
import sys
import tarfile
import tempfile
import time
import types
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

try:  # ZeroGPU decorator; harmless no-op when running locally / on CPU.
    import spaces  # type: ignore

    GPU = spaces.GPU
except Exception:  # pragma: no cover - local runs
    def GPU(*_a, **_k):
        if _a and callable(_a[0]) and not _k:
            return _a[0]
        return lambda fn: fn

import torch  # noqa: E402  (spaces must be imported before torch on ZeroGPU)
import gradio as gr  # noqa: E402

# ---------------------------------------------------------------------------
# Settings (env-overridable, conservative defaults for the free quota)
# ---------------------------------------------------------------------------
TRIPOSR_SHA = os.environ.get("TRIPOSR_SHA", "107cefdc244c39106fa830359024f6a2f1c78871")
IMAGE_SPACE = os.environ.get("SINA_IMAGE_SPACE", "sinasaket3535/sina-image")
MAX_INPUT_SIDE = 2048            # larger uploads are downscaled first
MC_RES_CHOICES = [128, 192, 256]  # marching-cubes grid; 256 = best detail
DEFAULT_MC_RES = 192
GPU_SECONDS = int(os.environ.get("SINA_3D_GPU_SECONDS", "45"))
VENDOR_DIR = Path(__file__).parent / "_vendor"
MOCK = os.environ.get("SINA_3D_MOCK") == "1"  # wiring tests without TripoSR (returns a coloured sphere)


# ---------------------------------------------------------------------------
# TripoSR as a library: fetch the MIT source at a pinned commit, and provide our
# own marching-cubes backend (scikit-image) so no CUDA extension build is needed.
# ---------------------------------------------------------------------------
def _ensure_triposr() -> None:
    root = VENDOR_DIR / f"TripoSR-{TRIPOSR_SHA}"
    if not (root / "tsr" / "system.py").exists():
        VENDOR_DIR.mkdir(parents=True, exist_ok=True)
        url = f"https://github.com/VAST-AI-Research/TripoSR/archive/{TRIPOSR_SHA}.tar.gz"
        with urllib.request.urlopen(url, timeout=120) as resp:  # noqa: S310 (pinned https url)
            data = resp.read()
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
            for member in tar.getmembers():
                name = member.name
                if not member.isfile() or os.path.isabs(name) or ".." in name.split("/"):
                    continue  # only plain files with safe relative paths
                if "/tsr/" not in name and not name.endswith("/LICENSE"):
                    continue
                target = (VENDOR_DIR / name).resolve()
                if not str(target).startswith(str(VENDOR_DIR.resolve()) + os.sep):
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                src = tar.extractfile(member)
                if src is not None:
                    target.write_bytes(src.read())
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))

    if "torchmcubes" not in sys.modules:
        from skimage import measure

        def marching_cubes(level: torch.Tensor, thresh: float):
            vol = level.detach().float().cpu().numpy()
            if not (vol.min() < thresh < vol.max()):
                raise ValueError("empty surface: the model found no object in this image")
            verts, faces, _n, _v = measure.marching_cubes(vol, level=thresh)
            # torchmcubes reports (x, y, z) = (k, j, i); TripoSR swaps back to (i, j, k).
            verts = np.ascontiguousarray(verts[:, ::-1])
            return torch.from_numpy(verts.copy()).float(), torch.from_numpy(faces.astype(np.int64))

        shim = types.ModuleType("torchmcubes")
        shim.marching_cubes = marching_cubes
        sys.modules["torchmcubes"] = shim


if not MOCK:
    _ensure_triposr()
    from tsr.system import TSR  # noqa: E402

ON_ZERO_GPU = bool(os.environ.get("SPACES_ZERO_GPU"))
DEVICE = "cuda" if (ON_ZERO_GPU or torch.cuda.is_available()) else "cpu"

def _load_triposr():
    """Build TripoSR and memory-map its weights (keeps peak RAM near one copy)."""
    from huggingface_hub import hf_hub_download
    from omegaconf import OmegaConf

    cfg = OmegaConf.load(hf_hub_download("stabilityai/TripoSR", "config.yaml"))
    OmegaConf.resolve(cfg)
    model = TSR(cfg)
    weights = hf_hub_download("stabilityai/TripoSR", "model.ckpt")
    try:
        state = torch.load(weights, map_location="cpu", mmap=True, weights_only=True)
    except Exception:
        state = torch.load(weights, map_location="cpu", weights_only=True)
    model.load_state_dict(state, assign=True)
    return model.eval()


MODEL = None
if not MOCK:
    MODEL = _load_triposr()
    MODEL.renderer.set_chunk_size(8192)
    MODEL.to(DEVICE)

_REMBG = None


def _rembg_session():
    global _REMBG
    if _REMBG is None:
        import rembg

        _REMBG = rembg.new_session("u2net")
    return _REMBG


# ---------------------------------------------------------------------------
# Pre-processing (runs on CPU, outside the GPU window)
# ---------------------------------------------------------------------------
def _has_real_alpha(img: Image.Image) -> bool:
    return img.mode == "RGBA" and img.getextrema()[3][0] < 250


def _center_object(rgba: Image.Image, fill: float = 0.85) -> Image.Image:
    arr = np.asarray(rgba)
    ys, xs = np.nonzero(arr[..., 3] > 16)
    if len(xs) == 0:
        raise gr.Error("No foreground object found. Try a photo with one clear subject.")
    crop = arr[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]
    side = int(max(crop.shape[:2]) / fill)
    canvas = np.zeros((side, side, 4), dtype=np.uint8)
    oy, ox = (side - crop.shape[0]) // 2, (side - crop.shape[1]) // 2
    canvas[oy: oy + crop.shape[0], ox: ox + crop.shape[1]] = crop
    return Image.fromarray(canvas, "RGBA")


def _on_gray(rgba: Image.Image) -> Image.Image:
    arr = np.asarray(rgba).astype(np.float32) / 255.0
    rgb = arr[..., :3] * arr[..., 3:4] + 0.5 * (1.0 - arr[..., 3:4])
    return Image.fromarray((rgb * 255.0).clip(0, 255).astype(np.uint8), "RGB")


def prepare(image: Image.Image, remove_bg: bool, fill: float) -> Image.Image:
    if image is None:
        raise gr.Error("Please upload an image first.")
    image = image.copy()
    image.thumbnail((MAX_INPUT_SIDE, MAX_INPUT_SIDE))
    if remove_bg and not _has_real_alpha(image):
        import rembg

        image = rembg.remove(image.convert("RGB"), session=_rembg_session())
    image = image.convert("RGBA")
    return _on_gray(_center_object(image, fill))


# ---------------------------------------------------------------------------
# GPU stage
# ---------------------------------------------------------------------------
@GPU(duration=GPU_SECONDS)
def _reconstruct(prepared: Image.Image, mc_res: int):
    if MOCK:
        import trimesh

        mesh = trimesh.creation.icosphere(subdivisions=2, radius=0.4)
        mesh.visual.vertex_colors = np.tile(np.asarray(prepared.resize((1, 1)).getpixel((0, 0)) + (255,), np.uint8), (len(mesh.vertices), 1))
        return mesh
    with torch.no_grad():
        codes = MODEL([prepared], device=DEVICE)
        mesh = MODEL.extract_mesh(codes, True, resolution=int(mc_res))[0]
    return mesh


def _export_glb(mesh) -> str:
    import trimesh

    if mesh.volume < 0:  # keep outward-facing triangles for viewers that cull back faces
        mesh.invert()
    # TripoSR is z-up; glTF is y-up.
    mesh.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0]))
    out = tempfile.NamedTemporaryFile(prefix="sina3d_", suffix=".glb", delete=False)
    out.close()
    mesh.export(out.name)
    return out.name


def image_to_3d(image: Image.Image, remove_background: bool = True,
                foreground_ratio: float = 0.85, mc_resolution: int = DEFAULT_MC_RES):
    """Turn one object photo into a vertex-coloured GLB mesh.

    Returns (glb_path, preprocessed_image, info_text).
    """
    t0 = time.time()
    fill = float(min(max(foreground_ratio, 0.5), 1.0))
    res = int(mc_resolution) if int(mc_resolution) in MC_RES_CHOICES else DEFAULT_MC_RES
    prepared = prepare(image, bool(remove_background), fill)
    try:
        mesh = _reconstruct(prepared, res)
    except ValueError as exc:
        raise gr.Error(str(exc)) from exc
    path = _export_glb(mesh)
    info = f"{len(mesh.vertices):,} vertices · {len(mesh.faces):,} faces · {time.time() - t0:.1f}s"
    return path, prepared, info


def text_to_3d(prompt: str, seed: int = 0, mc_resolution: int = DEFAULT_MC_RES):
    """Chain: prompt → SINA Image Space (Z-Image-Turbo) → TripoSR → GLB."""
    prompt = (prompt or "").strip()
    if not prompt:
        raise gr.Error("Write a short description of one object.")
    from gradio_client import Client

    try:
        client = Client(IMAGE_SPACE)
        styled = f"{prompt}, single object, centered, full view, plain light background, studio light"
        img_path, used_seed, _note = client.predict(
            styled, "1024x1024", 9, int(seed), True, api_name="/generate"
        )[:3]
    except Exception as exc:  # Space asleep, over quota, or blocked prompt
        raise gr.Error(f"The image step is unavailable right now ({type(exc).__name__}). "
                       "Upload an image in the first tab instead.") from exc
    glb, prepared, info = image_to_3d(Image.open(img_path), True, 0.85, mc_resolution)
    return glb, prepared, f"{info} · image seed {used_seed}"


# ---------------------------------------------------------------------------
# UI
# ---------------------------------------------------------------------------
INTRO = """# SINA 3D · تصویر به سه‌بعدی
Part of **SINA AI STUDIO**. Upload a photo of **one object** and get a GLB mesh (TripoSR, MIT).
تصویر یک شیء را بارگذاری کنید تا مدل سه‌بعدی GLB بسازد.

Free ZeroGPU quota: anonymous visitors get a small daily GPU allowance; when it runs out, try again later or sign in to Hugging Face.
"""

with gr.Blocks(title="SINA 3D") as demo:
    gr.Markdown(INTRO)
    with gr.Tab("Image → 3D"):
        with gr.Row():
            with gr.Column():
                inp = gr.Image(type="pil", image_mode="RGBA", label="Object photo", sources=["upload", "clipboard"])
                rm = gr.Checkbox(True, label="Remove background (rembg · u2net)")
                ratio = gr.Slider(0.5, 1.0, 0.85, step=0.05, label="Foreground ratio")
                res = gr.Dropdown(MC_RES_CHOICES, value=DEFAULT_MC_RES, label="Mesh resolution")
                go = gr.Button("Make 3D", variant="primary")
            with gr.Column():
                model3d = gr.Model3D(label="GLB", clear_color=[0.05, 0.05, 0.08, 1.0])
                prep = gr.Image(label="What the model saw", interactive=False)
                info = gr.Textbox(label="Info", interactive=False)
        go.click(image_to_3d, [inp, rm, ratio, res], [model3d, prep, info], api_name="image_to_3d",
                 concurrency_limit=1)
    with gr.Tab("Text → 3D"):
        gr.Markdown(f"Uses the SINA Image Space (`{IMAGE_SPACE}`) first, then TripoSR. Each run spends quota on both Spaces.")
        with gr.Row():
            with gr.Column():
                tp = gr.Textbox(label="Object (EN / فارسی)", placeholder="a red ceramic teapot")
                ts = gr.Number(0, precision=0, label="Seed (0 = random)")
                tres = gr.Dropdown(MC_RES_CHOICES, value=DEFAULT_MC_RES, label="Mesh resolution")
                tgo = gr.Button("Make 3D from text", variant="primary")
            with gr.Column():
                tmodel = gr.Model3D(label="GLB", clear_color=[0.05, 0.05, 0.08, 1.0])
                tprep = gr.Image(label="Generated image", interactive=False)
                tinfo = gr.Textbox(label="Info", interactive=False)
        tgo.click(text_to_3d, [tp, ts, tres], [tmodel, tprep, tinfo], api_name="text_to_3d",
                  concurrency_limit=1)
    gr.Markdown("Models: [TripoSR](https://huggingface.co/stabilityai/TripoSR) (MIT) · "
                "[rembg](https://github.com/danielgatis/rembg) (MIT) + U²-Net (Apache-2.0). "
                "Space code: original SINA AI STUDIO code, © M. Safarpour, all rights reserved (see the repository LICENSE).")

demo.queue(max_size=12, default_concurrency_limit=1)

if __name__ == "__main__":
    demo.launch(server_name=os.environ.get("HOST", "0.0.0.0"), server_port=int(os.environ.get("PORT", "7860")))

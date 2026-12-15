"""Publish the two SINA Spaces under the HF account the token belongs to.

Usage (token from env HF_TOKEN; never printed):  python publish_spaces.py
Free-only: requests ZeroGPU ('zero-a10g' flavour id) and never any paid hardware.
"""
import os
import sys
from huggingface_hub import HfApi

FREE_FLAVOURS = {"cpu-basic", "zero-a10g"}
SPACES = {"sina-image": "sina-image", "sina-3d": "sina-3d"}

api = HfApi(token=os.environ["HF_TOKEN"])
owner = api.whoami()["name"]
here = os.path.dirname(os.path.abspath(__file__))
for name, folder in SPACES.items():
    repo = f"{owner}/{name}"
    api.create_repo(repo, repo_type="space", space_sdk="gradio", private=False, exist_ok=True)
    api.upload_folder(repo_id=repo, repo_type="space", folder_path=os.path.join(here, folder),
                      ignore_patterns=["__pycache__/*", "_vendor/*", "*.pyc"],
                      commit_message="SINA AI STUDIO: publish Space")
    flavour = "zero-a10g"
    assert flavour in FREE_FLAVOURS
    try:
        api.request_space_hardware(repo, flavour)
        print(repo, "requested", flavour)
    except Exception as exc:  # e.g. account not eligible for ZeroGPU
        print(repo, "ZeroGPU NOT assigned:", type(exc).__name__, str(exc)[:300], file=sys.stderr)
    rt = api.get_space_runtime(repo)
    print(repo, "stage", rt.stage, "hardware", rt.hardware, "requested", rt.requested_hardware)

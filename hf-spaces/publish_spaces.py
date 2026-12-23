"""Publish the SINA Spaces under the HF account the token belongs to.

Usage (token from env HF_TOKEN; never printed):
    python publish_spaces.py                      # active Spaces: sina-music + sina-3d
    python publish_spaces.py sina-music           # just one
    python publish_spaces.py sina-music --retire-image
    python publish_spaces.py sina-image           # retired Space, only when named explicitly

Free-only: requests ZeroGPU ('zero-a10g' flavour id) or free CPU and never any paid hardware.
A free HF account hosts at most 2 ZeroGPU Spaces. Owner decision 2026-12-21: the two slots are
sina-music (ACE-Step) and sina-3d; sina-image is RETIRED (its code stays in the repo).
--retire-image moves an existing sina-image Space to free CPU and pauses it, freeing its ZeroGPU slot
(reversible: set its hardware back to ZeroGPU and restart it in the Space settings).

Exit codes: 0 ok, 3 token lacks write rights (nothing changed), 4 ZeroGPU not assigned.
"""
import os
import sys

from huggingface_hub import HfApi

FREE_FLAVOURS = {"cpu-basic", "zero-a10g"}
ACTIVE = ["sina-music", "sina-3d"]
RETIRED = ["sina-image"]
ALL = ACTIVE + RETIRED
IGNORE = ["__pycache__/*", "_vendor/*", "*.pyc", "test_*.py"]


def main(argv):
    names = [a for a in argv if not a.startswith("--")] or ACTIVE
    unknown = [n for n in names if n not in ALL]
    if unknown:
        print("unknown Space(s):", ", ".join(unknown), file=sys.stderr)
        return 2
    api = HfApi(token=os.environ["HF_TOKEN"])
    owner = api.whoami()["name"]
    here = os.path.dirname(os.path.abspath(__file__))

    if "--retire-image" in argv:
        repo = f"{owner}/sina-image"
        try:
            rt = api.get_space_runtime(repo)
            if rt.hardware not in (None, "cpu-basic") or rt.requested_hardware not in (None, "cpu-basic"):
                api.request_space_hardware(repo, "cpu-basic")
                print(repo, "moved to cpu-basic (ZeroGPU slot freed)")
            api.pause_space(repo)
            print(repo, "paused (retired)")
        except Exception as exc:  # Space missing, or token without write rights
            print(repo, "retire skipped:", type(exc).__name__, str(exc)[:200], file=sys.stderr)

    status = 0
    for name in names:
        repo = f"{owner}/{name}"
        try:
            api.create_repo(repo, repo_type="space", space_sdk="gradio", private=False, exist_ok=True)
            api.upload_folder(repo_id=repo, repo_type="space", folder_path=os.path.join(here, name),
                              ignore_patterns=IGNORE, commit_message="SINA AI STUDIO: publish Space")
        except Exception as exc:
            text = str(exc)
            if "403" in text or "rights" in text.lower() or "forbidden" in text.lower():
                print(repo, "NOT published: the token has no write rights (use a fine-grained token with write "
                      "access to the account's repos).", file=sys.stderr)
                return 3
            raise
        flavour = "zero-a10g"
        assert flavour in FREE_FLAVOURS
        try:
            api.request_space_hardware(repo, flavour)
            print(repo, "requested", flavour)
        except Exception as exc:  # e.g. both ZeroGPU slots in use, or account not eligible
            print(repo, "ZeroGPU NOT assigned:", type(exc).__name__, str(exc)[:300], file=sys.stderr)
            status = 4
        rt = api.get_space_runtime(repo)
        print(repo, "stage", rt.stage, "hardware", rt.hardware, "requested", rt.requested_hardware)
    return status


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

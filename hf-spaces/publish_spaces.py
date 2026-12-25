"""Publish the SINA Spaces under the HF account the token belongs to.

Usage (token from env HF_TOKEN; never printed):
    python publish_spaces.py                      # active Spaces: sina-video + sina-music
    python publish_spaces.py sina-video           # Wan 2.2 TI2V-5B video Space (router's own Space)
    python publish_spaces.py sina-music           # just one
    python publish_spaces.py sina-music --retire-image
    python publish_spaces.py sina-image           # retired Space, only when named explicitly

Free-only: requests ZeroGPU ('zero-a10g' flavour id) or free CPU and never any paid hardware.
A free HF account hosts at most 2 ZeroGPU Spaces, and only once it is older than 30 days (verified email);
Gradio Spaces on free CPU need PRO (HF answers 402 for both). Owner decision 2026-12-25: the two slots on the
collaborator account are sina-video (Wan 2.2) and sina-music (ACE-Step); sina-3d stays available by name;
sina-image is RETIRED (its code stays in the repo).
--retire-image moves an existing sina-image Space to free CPU and pauses it, freeing its ZeroGPU slot
(reversible: set its hardware back to ZeroGPU and restart it in the Space settings).

Exit codes: 0 ok, 3 token lacks write rights (nothing changed), 4 ZeroGPU not assigned,
5 account not eligible to host (HF 402: account younger than 30 days, or PRO needed; nothing changed).
"""
import os
import sys

from huggingface_hub import HfApi

FREE_FLAVOURS = {"cpu-basic", "zero-a10g"}
ACTIVE = ["sina-video", "sina-music"]
OPTIONAL = ["sina-3d"]
RETIRED = ["sina-image"]
ALL = ACTIVE + OPTIONAL + RETIRED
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
            # Ask for ZeroGPU at creation: HF refuses free cpu-basic Gradio Spaces for non-PRO accounts.
            api.create_repo(repo, repo_type="space", space_sdk="gradio", space_hardware="zero-a10g",
                            private=False, exist_ok=True)
            api.upload_folder(repo_id=repo, repo_type="space", folder_path=os.path.join(here, name),
                              ignore_patterns=IGNORE, commit_message="SINA AI STUDIO: publish Space")
        except Exception as exc:
            text = str(exc)
            if "402" in text or "Payment Required" in text:
                print(repo, "NOT published: Hugging Face says this account cannot host it for free yet "
                      "(ZeroGPU needs an account older than 30 days with a verified email; free CPU Gradio "
                      "Spaces need PRO). Nothing was bought or changed.", file=sys.stderr)
                return 5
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

#!/usr/bin/env python3
"""Upload $GAMELIB_STAGE to the public Hugging Face dataset ($HF_REPO, default 90nili/sina-game-library).

The token is read by huggingface_hub from the HF_TOKEN environment variable (or `hf auth login`);
it is never stored in this repo. Free: public datasets cost nothing on Hugging Face.

  HF_TOKEN=... GAMELIB_STAGE=./stage python3 hf_upload.py            # full upload
  HF_TOKEN=... python3 hf_upload.py --models-only                    # replace models/** only
"""
import os, sys
from huggingface_hub import HfApi

if not os.environ.get('HF_TOKEN'):
    sys.exit('HF_TOKEN is not set (export it in your shell; never commit it)')
repo = os.environ.get('HF_REPO', '90nili/sina-game-library')
stage = os.path.abspath(os.environ.get('GAMELIB_STAGE', 'stage'))
api = HfApi()
api.create_repo(repo, repo_type='dataset', private=False, exist_ok=True)
kw = {}
if '--models-only' in sys.argv:
    kw = dict(allow_patterns=['models/**', 'README.md', 'manifest.full.json'], delete_patterns=['models/**'])
info = api.upload_folder(repo_id=repo, repo_type='dataset', folder_path=stage,
                         commit_message=os.environ.get('HF_COMMIT_MESSAGE', 'SINA game library: CC0 assets + manifest'), **kw)
print(info)

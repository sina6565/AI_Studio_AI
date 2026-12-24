# SnapDeploy container 2 ("engine"): Persian TTS with Piper for the api
# container (PIPER_REMOTE_URL + shared secret). Small plan limits:
# <= 3,000 bytes, <= 2 stages. Build context: repo root.
# piper-tts is GPL-3.0-or-later, installed unmodified and run as a separate
# process (docs/TTS_PIPER.md). Docs: docs/DEPLOY_SNAPDEPLOY.md.
FROM node:24-bookworm-slim
ARG PIPER_TTS_VERSION=1.9.0
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv lame ca-certificates \
 && python3 -m venv /opt/piper \
 && /opt/piper/bin/pip install --no-cache-dir "piper-tts==${PIPER_TTS_VERSION}" \
 && ln -s /opt/piper/bin/piper /usr/local/bin/piper \
 && piper --version \
 && rm -rf /var/lib/apt/lists/* /root/.cache
# Default voice, pinned revision + SHA-256 (same as deploy/full/Dockerfile).
ENV PIPER_VOICES_DIR=/app/piper-voices
ARG R=7e394cbe8861b97c4b4bccbae60f2ce57dcd916f
RUN mkdir -p $PIPER_VOICES_DIR && cd $PIPER_VOICES_DIR \
 && b="https://huggingface.co/rhasspy/piper-voices/resolve/$R/fa/fa_IR/amir/medium/fa_IR-amir-medium" \
 && /opt/piper/bin/python -c "import sys,urllib.request as u;[u.urlretrieve(x,x.split('/')[-1]) for x in sys.argv[1:]]" "$b.onnx" "$b.onnx.json" \
 && echo "e8c2f4c8381bec787bec81cedf6d0b32ddeb5eaeb136cc1c554014614eefe443  fa_IR-amir-medium.onnx" | sha256sum -c - \
 && echo "fd8f253ea8b1233416d13fecc224ac72aede19e6eaf10a8ec9002dae46969130  fa_IR-amir-medium.onnx.json" | sha256sum -c -
COPY deploy/snapdeploy/engine-server.js /app/engine-server.js
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
USER node
EXPOSE 3000
CMD ["node", "/app/engine-server.js"]

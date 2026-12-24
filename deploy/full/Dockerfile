# Full production image: backend + frontend + pinned Godot (web export) +
# Piper Persian TTS. Used by Render (render.yaml) and the CI "Docker image"
# job. Too big for SnapDeploy Small (see the repo-root Dockerfile for that).
# Build context: repo root:  docker build -f deploy/full/Dockerfile .

# ---------- Build Stage: backend ----------
FROM node:24-alpine AS backend-builder

WORKDIR /app

COPY backend/package*.json ./
RUN npm ci --no-audit --no-fund

COPY backend/ .
RUN npm run build

# ---------- Build Stage: frontend ----------
FROM node:24-alpine AS frontend-builder

WORKDIR /app

COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ .
# Same-origin API: the backend serves this build and the API under /api/v1.
ENV VITE_API_URL=/api
RUN npm run build

# ---------- Godot 4.7.2 headless (SINA engine tool layer, E1) ----------
# Official release, SHA-512 pinned and checked against SHA512-SUMS.txt by
# fetch-godot.sh. Only the binary and the web engine files are kept (~180 MB);
# the 1.3 GB export-template archive never reaches the final image.
# Build with --build-arg INSTALL_GODOT=false for an image without Godot
# (one-prompt games then use the scene-viewer fallback).
FROM debian:bookworm-slim AS godot
ARG INSTALL_GODOT=true
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip \
 && rm -rf /var/lib/apt/lists/*
COPY tools/godot-engine-runner/scripts/fetch-godot.sh /tmp/fetch-godot.sh
RUN mkdir -p /opt/godot \
 && if [ "$INSTALL_GODOT" = "true" ]; then \
      GODOT_HOME=/opt/godot bash /tmp/fetch-godot.sh \
   && rm -rf /opt/godot/templates /opt/godot/web/godot.html /opt/godot/web/godot.offline.html /opt/godot/web/godot.service.worker.js ; \
    fi

# ---------- Production Stage ----------
# Debian slim (glibc) instead of Alpine: Piper's onnxruntime wheels are
# manylinux-only and do not run on musl.
FROM node:24-bookworm-slim

WORKDIR /app

# ---- Piper Persian TTS (free, self-hosted) ----
# piper-tts (OHF-Voice/piper1-gpl) is GPL-3.0-or-later. It is installed
# unmodified in its own virtualenv and the Node backend only runs the `piper`
# executable as a separate process (stdin text -> stdout WAV); nothing links or
# imports it. lame (LGPL) encodes MP3 the same way. See docs/TTS_PIPER.md.
ARG PIPER_TTS_VERSION=1.9.0
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv lame ca-certificates \
 && python3 -m venv /opt/piper \
 && /opt/piper/bin/pip install --no-cache-dir "piper-tts==${PIPER_TTS_VERSION}" \
 && ln -s /opt/piper/bin/piper /usr/local/bin/piper \
 && piper --version \
 && rm -rf /var/lib/apt/lists/* /root/.cache
# Default Persian voice baked into the image (pinned revision + SHA-256) so the
# first request does not wait for a 63 MB download; other allowed voices are
# downloaded on first use into PIPER_VOICES_DIR (ephemeral on Render free).
ENV PIPER_VOICES_DIR=/app/piper-voices
ARG PIPER_PRELOAD_VOICE=true
ARG PIPER_VOICES_REVISION=7e394cbe8861b97c4b4bccbae60f2ce57dcd916f
RUN mkdir -p "$PIPER_VOICES_DIR" && if [ "$PIPER_PRELOAD_VOICE" = "true" ]; then \
      base="https://huggingface.co/rhasspy/piper-voices/resolve/${PIPER_VOICES_REVISION}/fa/fa_IR/amir/medium/fa_IR-amir-medium" \
   && /opt/piper/bin/python -c "import sys,urllib.request; [urllib.request.urlretrieve(u, f) for u, f in zip(sys.argv[1::2], sys.argv[2::2])]" \
        "$base.onnx" "$PIPER_VOICES_DIR/fa_IR-amir-medium.onnx" "$base.onnx.json" "$PIPER_VOICES_DIR/fa_IR-amir-medium.onnx.json" \
   && echo "e8c2f4c8381bec787bec81cedf6d0b32ddeb5eaeb136cc1c554014614eefe443  $PIPER_VOICES_DIR/fa_IR-amir-medium.onnx" | sha256sum -c - \
   && echo "fd8f253ea8b1233416d13fecc224ac72aede19e6eaf10a8ec9002dae46969130  $PIPER_VOICES_DIR/fa_IR-amir-medium.onnx.json" | sha256sum -c - ; \
    fi

COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=backend-builder /app/dist ./dist

# Website Builder v2 sandbox template: React 18 + TypeScript + esbuild,
# installed ONCE here so no per-build npm install or network is needed.
# Generated sites are type-checked (tsc) and bundled (esbuild) against it.
COPY backend/website-template/package.json backend/website-template/package-lock.json ./website-template/
RUN npm ci --prefix website-template --include=dev --no-audit --no-fund && npm cache clean --force
COPY backend/website-template/tsconfig.json backend/website-template/README.md ./website-template/
COPY backend/website-template/src ./website-template/src
ENV WEBSITE_TEMPLATE_DIR=/app/website-template

# SINA engine tool layer: pinned Godot + SINA's runner files (GDScript op
# interpreter, templates, vetted scripts, web loader). One Godot process at a
# time in low-memory "pack" export mode (~100 MB RSS) keeps 512 MB hosts safe;
# the editor exporter (~700 MB) is not used here.
COPY --from=godot /opt/godot /opt/godot
COPY tools/godot-engine-runner ./godot-engine-runner
ENV GODOT_HOME=/opt/godot \
    ENGINE_RUNNER_DIR=/app/godot-engine-runner \
    ENGINE_MAX_CONCURRENCY=1 \
    ENGINE_EXPORT_MODE=pack \
    GODOT_ALLOW_MODEL_SCRIPTS=false

# Optional motion-graphics renderer (off by default; build with
# --build-arg INSTALL_MOTION=true). HyperFrames (Apache-2.0, pinned) renders
# SINA's HTML scene templates to MP4 in Debian's Chromium; ffmpeg mixes the
# music. Chromium needs ~250 MB RAM per render worker, so on a 512 MB host keep
# MOTION_RENDER_WORKERS=1. Runtime switch: MOTION_GRAPHICS_ENABLED=true.
ARG INSTALL_MOTION=false
ARG HYPERFRAMES_VERSION=0.10.62
RUN if [ "$INSTALL_MOTION" = "true" ]; then \
      apt-get update \
   && apt-get install -y --no-install-recommends chromium ffmpeg fonts-dejavu-core \
   && DO_NOT_TRACK=1 npm install -g "hyperframes@${HYPERFRAMES_VERSION}" --no-audit --no-fund \
   && npm cache clean --force && rm -rf /var/lib/apt/lists/* ; \
    fi
ENV HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium \
    DO_NOT_TRACK=1 \
    MOTION_RENDER_WORKERS=1

# Built web frontend; Express serves it (see resolveFrontendDist in
# backend/src/app.ts) while /health and /api/v1 keep their exact behavior.
COPY --from=frontend-builder /app/dist ./public

ENV NODE_ENV=production
ENV HOST=0.0.0.0

EXPOSE 3000

CMD ["node", "dist/index.js"]

# SINA AI STUDIO backend + pinned Godot 4.7.2 (headless) — optional image.
#
# Same app as the root Dockerfile, on Debian slim (Godot's official Linux
# builds need glibc; the root image is Alpine/musl). Adds:
#   /opt/godot/bin/godot   pinned 4.7.2-stable, SHA-512 verified (fetch-godot.sh)
#   /opt/godot/web/        web_nothreads_release engine files (godot.js / godot.wasm)
#   bubblewrap             sandbox for model-authored GDScript (only when user namespaces exist)
#
# Build from the repo root:
#   docker build -f tools/godot-engine-runner/Dockerfile -t sina-ai-studio:godot .
#
# Memory: Node + one Godot process in pack-export mode stays well under 512 MB
# (measured in CI with --memory=512m). Keep ENGINE_MAX_CONCURRENCY=1 there and
# do not use ENGINE_EXPORT_MODE=editor (the editor exporter peaks at ~700 MB).

# ---------- Godot (download + verify, nothing else kept) ----------
FROM debian:bookworm-slim AS godot
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip \
 && rm -rf /var/lib/apt/lists/*
COPY tools/godot-engine-runner/scripts/fetch-godot.sh /tmp/fetch-godot.sh
RUN GODOT_HOME=/opt/godot bash /tmp/fetch-godot.sh \
 && rm -rf /opt/godot/templates /opt/godot/web/godot.html /opt/godot/web/godot.offline.html /opt/godot/web/godot.service.worker.js

# ---------- Build Stage: backend ----------
FROM node:24-bookworm-slim AS backend-builder
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY backend/ .
RUN npm run build

# ---------- Build Stage: frontend ----------
FROM node:24-bookworm-slim AS frontend-builder
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ .
ENV VITE_API_URL=/api
RUN npm run build

# ---------- Production Stage ----------
FROM node:24-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends bubblewrap util-linux \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=backend-builder /app/dist ./dist

COPY backend/website-template/package.json backend/website-template/package-lock.json ./website-template/
RUN npm ci --prefix website-template --include=dev --no-audit --no-fund && npm cache clean --force
COPY backend/website-template/tsconfig.json backend/website-template/README.md ./website-template/
COPY backend/website-template/src ./website-template/src
ENV WEBSITE_TEMPLATE_DIR=/app/website-template

COPY --from=frontend-builder /app/dist ./public
COPY tools/godot-engine-runner ./godot-engine-runner
COPY --from=godot /opt/godot /opt/godot

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    GODOT_HOME=/opt/godot \
    ENGINE_RUNNER_DIR=/app/godot-engine-runner \
    ENGINE_MAX_CONCURRENCY=1 \
    ENGINE_EXPORT_MODE=pack \
    GODOT_ALLOW_MODEL_SCRIPTS=false

# Godot and the API run as the unprivileged "node" user.
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]

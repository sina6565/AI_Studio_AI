# SnapDeploy container 1 ("api"): backend API + built web frontend.
# Small plan limits: <= 3,000 bytes, <= 2 stages (CI checks). No Godot, no
# Piper here: games use the scene-viewer fallback, Persian TTS goes to the
# engine container (PIPER_REMOTE_URL). Build context: repo root.
# Full image (Godot + Piper, Render): deploy/full/Dockerfile.
# Docs: docs/DEPLOY_SNAPDEPLOY.md.
FROM node:24-bookworm-slim AS build
WORKDIR /src
COPY backend/package*.json backend/
COPY backend/website-template/package*.json backend/website-template/
COPY frontend/package*.json frontend/
RUN npm ci --prefix backend --no-audit --no-fund \
 && npm ci --prefix backend/website-template --include=dev --no-audit --no-fund \
 && npm ci --prefix frontend --no-audit --no-fund
COPY backend backend
COPY frontend frontend
# Same-origin API: Express serves this build and /api/v1.
ENV VITE_API_URL=/api
# Test build for invited testers: no launch-campaign lock (preview keeps it).
ENV VITE_CAMPAIGN_MODE=false
RUN npm run build --prefix backend \
 && npm run build --prefix frontend \
 && npm prune --omit=dev --prefix backend \
 && npm cache clean --force

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /src/backend/package.json ./
COPY --from=build /src/backend/node_modules ./node_modules
COPY --from=build /src/backend/dist ./dist
COPY --from=build /src/backend/website-template ./website-template
COPY --from=build /src/frontend/dist ./public
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    WEBSITE_TEMPLATE_DIR=/app/website-template \
    GODOT_ENGINE_ENABLED=false
EXPOSE 3000
CMD ["node", "dist/index.js"]

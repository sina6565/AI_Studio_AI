# Free staging on Render (10-person test)

All services below have free tiers; no paid plan is required.

1. **MongoDB Atlas** – create a free M0 cluster, allow access from anywhere (0.0.0.0/0), copy the `mongodb+srv://...` string.
2. **Upstash** – create a free Redis database, copy the `rediss://...` URL.
3. **Render** – New → Blueprint → pick this repo. Render reads `render.yaml`.
   Fill `MONGODB_URI`, `REDIS_URL`, `CORS_ORIGIN` (the service's onrender.com URL), and optionally `GEMINI_API_KEY` (then set `GEMINI_ENABLED=true`).
4. Deploy manually (autoDeploy is off), then open `/health` (liveness) and `/health/ready` (database).

Notes
- Free web services sleep after 15 minutes idle; the first request takes about a minute.
- The filesystem is ephemeral: generated files under `STORAGE_PATH` are lost on restart.
- Image generation: Cloudflare Workers AI provider is planned as primary (separate PR).

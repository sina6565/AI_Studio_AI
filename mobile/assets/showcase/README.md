# Showcase media (mobile v2, 2026-12-19)

All files here are original to SINA AI STUDIO. No third-party footage, characters, logos or trademarks.

| File | What | Source |
|---|---|---|
| `pro-*.mp4` + `pro-*.webp` | GAME showcase (owner 2026-12-21): five short muted H.264 loops, 640×360, with poster frames — Desert Rally, Neon Duel (fighting), Star Strike (space shooter), Star Arena 3D, Neon Run 3D | Recorded headless from SINA's own builds: the web landing's code-drawn scenes (`frontend/src/components/cinematic/scenes/GameReel.tsx`) and real Godot 4.7.2 builds of `arena3d` / `runner3d` with the pro 3D look (Kenney / Poly Haven CC0 library). Same footage as the website, smaller. |
| `genre-*.webp` | One real capture per action game type (casual types are text only) | Screenshots of SINA builder output (types without a capture show the animated preview). |
| `video-scene-*.webp`, `video-thumb-*.webp` | 4 original sci-fi film stills (crystal titan in a night city, starship armada, hover-car chase, red-desert explorer) | Generated for SINA AI STUDIO; prompts asked for original designs, no franchise characters, no readable text. |

Replace any of them by dropping a file with the same name; `src/media/showcase.ts` is the single registry.

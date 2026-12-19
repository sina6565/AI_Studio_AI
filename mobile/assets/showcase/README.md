# Showcase media (mobile v2, 2026-12-19)

All files here are original to SINA AI STUDIO. No third-party footage, characters, logos or trademarks.

| File | What | Source |
|---|---|---|
| `gameplay-reel.mp4` | 26 s muted H.264 loop, 960×540, ~0.7 MB | Cut with ffmpeg from (a) a real-time browser recording of the web landing's in-engine scenes (`frontend/src/components/cinematic/scenes/GameReel.tsx`: fighting duel, rally stage, arcade shooter — drawn by code) and (b) real builds from SINA's Godot game builder (neon 3D arena, top-down racing, match-3, endless flyer; Kenney CC0 models where used). |
| `game-still-*.webp` | 4 frames of that reel | Poster / fallback where video can't play (web preview, tests). |
| `genre-*.webp` | One real capture per game type | Screenshots of SINA builder output (types without a capture show the animated preview). |
| `video-scene-*.webp`, `video-thumb-*.webp` | 4 original sci-fi film stills (crystal titan in a night city, starship armada, hover-car chase, red-desert explorer) | Generated for SINA AI STUDIO; prompts asked for original designs, no franchise characters, no readable text. |

Replace any of them by dropping a file with the same name; `src/media/showcase.ts` is the single registry.

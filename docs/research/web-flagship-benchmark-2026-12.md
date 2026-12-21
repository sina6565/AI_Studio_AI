# Web flagship benchmark — what makes AI creation homes feel premium (2026-12-21)

**Goal (owner, 2026-12-21):** the website is the main product; it must be at least as beautiful as the mobile app (orbit planets around the S) and look world-class next to the few platforms with comparable reach.

**Method (kept short, read-only):**
- TAAFT public MCP `https://theresanaiforthat.com/mcp/` — 3 calls today (1 × `lookup_tools` for 14 leader slugs, 2 × `search_tools` sorted by popularity: "all-in-one AI creative studio…" and "AI game creation platform"). Well under the 30/min, 100/day public quota. Nothing scraped, no tools run.
- Public home pages read as text with a fetcher (no assets downloaded, no code copied): Higgsfield, Krea, Lovable, Tripo, YouArt (2026-12-21), plus Runway, Pika, Luma, Suno, Udio, Meshy from the 2026-12-19 review (`/workspace/work/web1219/aaa-review.md`, summarised here).
- Study only: patterns are described in our own words; no code, copy, imagery or trademarks were reused.

## TAAFT signals

- Listed on TAAFT (`lookup_tools`): runwayml, luma-ai, udio, meshy, rosebud-ai, lovable, framer, higgsfield-ai. Not under those slugs: pika, suno-ai, tripo-ai, v0, krea, leonardo-ai.
- Closest "one studio for everything" entries by popularity: **YouArt** ("Agentic Creative OS, All in One Creative Suite" — video, images, 3D models, scripts, interactives on one canvas), Kuvu AI (image + video + music), Yolly AI. For games: Morpheo ("Describe it. Get a working app, game or site instantly"), GPTGame, Rosebud. None of them combines **games + websites + film + music + characters + 3D in EN and FA** — that is SINA's position, and the home must say it in one glance.

## Patterns that read as "premium"

| # | Pattern | Who does it | Why it works |
|---|---|---|---|
| 1 | **The first screen is a place to start making** — one large prompt box (often with an upload slot) and a handful of quick-start chips | Lovable ("Build something Lovable" + rotating example asks), Tripo ("Upload an image… / Start Creating"), Suno, Pika, Meshy, YouArt ("Your next film starts with one line") | The product *is* the hero; no login wall, no competing panels. |
| 2 | **Every visual is a real output, in motion** — muted autoplay loops and posters, labelled with the model that made them | Higgsfield ("Made with …" walls with views + *Recreate*), Krea (template cards with video posters), Runway, Luma, YouArt (keyframes → finished film strip) | Proof without words; motion makes the page feel alive. |
| 3 | **A story of the workflow** — idea → steps → finished artefact, shown as a small timeline/agent log | YouArt ("Wrote the script · Made 4 shots · Cut a 26-second film"), Udio (Describe · Lyrics · Tuning · Generate), Tripo (photo → parts → print) | Explains an agentic product in 3 seconds. |
| 4 | **Proof strip** — logos, counts, ratings | Tripo (partners + "20M+ creators, 200M models"), Lovable ("1 Million+ projects/week"), Meshy, Suno | Trust. *SINA rule: only true numbers (13 game genres, 6 worlds, EN + FA, free-model stack) — no invented counts or logos.* |
| 5 | **Calm, large type + lots of negative space**, one accent colour, glass only where it frames footage | Luma, Runway, Lovable | Reads expensive; footage carries the colour. |
| 6 | **Model / world tiles with an image each**, not tiny chips | Krea (model cards), Tripo (feature tiles), Higgsfield (model rails) | Scannable, tappable, legible. |
| 7 | **Playable media cards** for audio — cover, waveform, play, duration, "Remix/Recreate" | Suno, Udio | AUDIO must *sound*; a bar-graph equaliser proves nothing. |
| 8 | **Motion discipline** — slow camera moves, no element fights the CTA, reduced-motion respected | Luma, Runway | Cinematic without nausea; accessible. |
| 9 | **Pricing transparency + FAQ** at the bottom, free path first | Tripo ("200 free credits every month"), YouArt (Free Mode explained), Krea | Removes the last objection. |
| 10 | **Agents & MCP as a feature** | Krea, YouArt, Higgsfield (MCP for Claude/ChatGPT) | SINA already ships an MCP server (`/api/v1/studio-mcp`, off by default) — worth a line on the site later. |

## What SINA does with it (this round)

1. **Cinematic orbit universe on the web home (WebGL, desktop/laptop).** Gold core planet with the black-chrome S and film reel at the centre; six themed planets (GAME castle island, WEB glass city, VIDEO red planet + camera, AUDIO purple waveform, CHARACTER heroine, 3D blue cube city) orbit on a tilted ring with **large readable labels**. Hover focuses a planet (orbit eases to a stop), click flies the camera into it and enters its world. Scrolling the hero tours the six planets one by one with a glass caption card each. Bloom + subtle film grain + vignette; the 2D poster paints first (LCP) and stays as the fallback for phones, low-end GPUs, Data Saver and reduced motion.
2. **Prompt-first hero (pattern 1).** One glass prompt box ("Describe a game, a site, a song, a film…") with six world chips. During the launch campaign it opens the existing *Coming soon — register your email* dialog; nothing runs.
3. **AUDIO world first (pattern 7).** A footage-first showcase of playable tracks made by SINA's own procedural audio engine (original code, no samples, no models), each with a generated cover, live waveform and play/pause — instead of a generic equaliser.
4. **Proof with true numbers only (pattern 4)** and world tiles with art (pattern 6).
5. **Accessibility & motion**: keyboard-reachable planets, visible focus, AA contrast on labels and the prompt box, `prefers-reduced-motion` → still poster; RTL mirrors the layout without collisions.

## Not done here (next)

- Real AI music (ACE-Step Space, PR #237) — swap the procedural tracks for ACE-Step output once the owner deploys the Space.
- Real video loops for the VIDEO world (owner film slot `frontend/src/components/stage/worldFilms.ts`).
- A "Made with SINA" community wall needs real user output after launch (no fake entries).

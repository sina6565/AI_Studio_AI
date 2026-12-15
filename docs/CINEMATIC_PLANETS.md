# Cinematic landing — procedural planets

The planets on `/` (`frontend/src/components/cinematic/scene`) are drawn entirely
with procedural GLSL (value-noise fbm, cellular craters, derivative bump
mapping). **No textures, images or third-party art are used for the planets**,
so there is no asset licence to track and the bundle stays small. (The only
bitmap in the scene is the SINA lockup, which is first-party brand art.)

| World | Type (`kind`) | Look | Ring |
|---|---|---|---|
| GAME | rocky | Mars-like cratered highlands, basalt plains, glowing lava rifts on the night side | — |
| WEB | terran | oceans, continents, polar caps, drifting clouds, cyan city lights at night | — |
| VIDEO | gas | banded giant with a great storm | yes |
| AUDIO | gas | green banded giant | — |
| CHARACTER | terran | magenta oceans, pink continents, clouds | — |
| 3D | ice | frost plains, cracked crust, craters | yes |
| SINA core | molten giant | gold surface, molten rivers glowing on the night side | particle rings |

Lighting: one distant sun (`SUN` in `CosmosScene.tsx`) gives every body a real
day side, soft twilight terminator and dark night side; a thin back-face shell
adds the atmosphere rim in each world's theme colour.

Performance knobs (`Quality` in `CosmosScene.tsx`): DPR capped at 1.25 on
phones / 1 on low-end devices (≤4 cores or ≤3 GB) and drops to 1 when
`PerformanceMonitor` sees FPS decline; low-end devices also get fewer fbm
octaves, 40-segment spheres and no crater pass (`LOWEND` define). Reduced
motion or no WebGL → static page; a runtime WebGL failure falls back to the
poster via `SceneBoundary`.

On portrait screens the hero camera fits the whole orbit to the viewport width
(with perspective margin), looks from higher up so the orbit opens vertically,
and planets render 1.4× larger.

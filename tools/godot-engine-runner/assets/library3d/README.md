# SINA CC0 3D asset library

Vetted assets SINA AI STUDIO copies into generated Godot games (engine tool `engine.asset3d_place`).
**Policy: CC0-1.0 only.** Every source licence page was read on 2026-12-19 (Kenney asset pages + https://kenney.nl/support,
https://polyhaven.com/license, https://docs.ambientcg.com/license/) and each pack's licence text is in `LICENSES/`.
No CC-BY-NC, GPL, unclear-licence, ripped or trademarked assets. Games reference assets by catalog id only;
the planner / agent can never pass a URL or a path.

Files are pinned by SHA-256 in `manifest.json` (and the generated `backend/src/engine/catalog/library3d.generated.ts`);
the catalog test re-hashes them. Rebuild with `tools/godot-engine-runner/scripts/library3d/build_library3d.py` (original
archives are pinned by SHA-256 there; Kenney download links are signed and expire, so the archive hash is the pin).

56 assets, 3.86 MB in total. Attribution is not required by CC0; credited anyway:
models + sounds by **Kenney** (www.kenney.nl), skies by **Poly Haven** (Greg Zaal, Jarod Guest), PBR materials by **ambientCG**.

| id | kind | title | author | source | licence | changes |
|---|---|---|---|---|---|---|
| `char_oobi` | character | Character Oobi (animated) | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `char_oodi` | character | Character Oodi (animated) | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `char_ooli` | character | Character Ooli (animated) | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `char_oopi` | character | Character Oopi (animated) | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `char_oozi` | character | Character Oozi (animated) | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `coin_gold` | pickup | Gold coin | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `star` | pickup | Star | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `jewel` | pickup | Jewel | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `heart` | pickup | Heart | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `crate` | obstacle | Wooden crate | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `crate_strong` | obstacle | Reinforced crate | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `barrel` | obstacle | Barrel | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `spike_block` | obstacle | Spike block | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `spike_block_wide` | obstacle | Wide spike block | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `trap_spikes` | obstacle | Floor spikes | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `rock_large` | obstacle | Large rock | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `statue_block` | obstacle | Stone block | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `log_large` | obstacle | Large log | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `fence_planks` | obstacle | Plank fence | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `tree` | prop | Round tree | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `tree_pine` | prop | Pine tree | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `tree_snow` | prop | Snowy tree | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `tree_detailed` | prop | Detailed tree | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `tree_fall` | prop | Autumn tree | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `tree_palm` | prop | Palm tree | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `cactus` | prop | Cactus | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `rock_tall` | prop | Tall rock | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `bush` | prop | Large bush | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `mushrooms` | prop | Mushrooms | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `flowers` | prop | Flowers | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `grass` | prop | Grass tuft | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `statue_obelisk` | prop | Obelisk | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `campfire` | prop | Campfire | Kenney (www.kenney.nl) | https://kenney.nl/assets/nature-kit | CC0-1.0 | none |
| `flag` | prop | Flag | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `chest` | prop | Chest | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `block_grass` | block | Grass block | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `block_snow` | block | Snow block | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `platform` | block | Platform | Kenney (www.kenney.nl) | https://kenney.nl/assets/platformer-kit | CC0-1.0 | external colormap texture embedded into the .glb (no content change) |
| `sky_day` | sky | Kloofendal 48d Partly Cloudy (Pure Sky) | Greg Zaal, Jarod Guest / Poly Haven | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0-1.0 | Poly Haven tonemapped JPG resized to 2048x1024 |
| `sky_dusk` | sky | Qwantani Dusk 2 (Pure Sky) | Greg Zaal, Jarod Guest / Poly Haven | https://polyhaven.com/a/qwantani_dusk_2_puresky | CC0-1.0 | Poly Haven tonemapped JPG resized to 2048x1024 |
| `sky_night` | sky | Satara Night (No Lamps) | Greg Zaal / Poly Haven | https://polyhaven.com/a/satara_night_no_lamps | CC0-1.0 | Poly Haven tonemapped JPG resized to 2048x1024 |
| `tex_grass` | texture | Grass 004 | ambientCG | https://ambientcg.com/a/Grass004 | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `tex_ground` | texture | Ground 037 | ambientCG | https://ambientcg.com/a/Ground037 | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `tex_paving` | texture | Paving Stones 070 | ambientCG | https://ambientcg.com/a/PavingStones070 | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `tex_asphalt` | texture | Asphalt 026 B | ambientCG | https://ambientcg.com/a/Asphalt026B | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `tex_planks` | texture | Planks 021 | ambientCG | https://ambientcg.com/a/Planks021 | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `tex_metal` | texture | Metal Plates 006 | ambientCG | https://ambientcg.com/a/MetalPlates006 | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `tex_rock` | texture | Rock 030 | ambientCG | https://ambientcg.com/a/Rock030 | CC0-1.0 | 1K maps resized to 512x512 JPG |
| `sfx_pickup` | sfx | Coin pickup (confirmation_001) | Kenney (www.kenney.nl) | https://kenney.nl/assets/interface-sounds | CC0-1.0 | none |
| `sfx_powerup` | sfx | Power-up (powerUp3) | Kenney (www.kenney.nl) | https://kenney.nl/assets/digital-audio | CC0-1.0 | none |
| `sfx_jump` | sfx | Jump (phaseJump1) | Kenney (www.kenney.nl) | https://kenney.nl/assets/digital-audio | CC0-1.0 | none |
| `sfx_hit` | sfx | Hit (impactPunch_heavy_000) | Kenney (www.kenney.nl) | https://kenney.nl/assets/impact-sounds | CC0-1.0 | none |
| `sfx_land` | sfx | Land (impactSoft_medium_000) | Kenney (www.kenney.nl) | https://kenney.nl/assets/impact-sounds | CC0-1.0 | none |
| `sfx_click` | sfx | UI click (click_001) | Kenney (www.kenney.nl) | https://kenney.nl/assets/interface-sounds | CC0-1.0 | none |
| `sfx_win` | sfx | Win jingle (jingles_NES00) | Kenney (www.kenney.nl) | https://kenney.nl/assets/music-jingles | CC0-1.0 | none |
| `sfx_lose` | sfx | Lose jingle (jingles_NES09) | Kenney (www.kenney.nl) | https://kenney.nl/assets/music-jingles | CC0-1.0 | none |

# Room design gates for one-prompt 3D games (arena3d)

Since 2026-12-25 every `arena3d` room the Godot builder makes is designed and checked
against the room-design doctrine of the open agent skill **build-3d-game-rooms** v0.3.3
by tabutyn (MIT — notice in [third_party/build-3d-game-rooms-LICENSE.md](third_party/build-3d-game-rooms-LICENSE.md)).
Code: `backend/src/game/godot/roomDesign.ts`; tests: `backend/tests/game-room-design.test.ts`.

The skill is a human-reviewed Blender pipeline (Function → Form → Runtime gates, evidence
package, explicit approvals). SINA's builder has no human in the loop, so every doctrine rule
that can be decided from layout data became a machine check that runs in the genre's
`prepare` step, before Godot starts. A room that cannot pass fails with `LAYOUT_INVALID`
and goes to the repair loop. (SINA's separate UE5/Blender "3D Game Lab" path keeps the
human Function/Form approvals — see [3D_GAME_ROOM_PIPELINE.md](3D_GAME_ROOM_PIPELINE.md).)

## Doctrine → automated check (family `gameplay-room`)

| Doctrine rule | Check | How |
|---|---|---|
| Reserve the player's movement envelope before dressing | `spawnReserve` | no obstacle within 4 m (plan distance) of the spawn |
| Exterior boundaries have thickness and overlap; no leaks | `containment` | four 1 m walls, each overlapping its neighbours at the corners; every pickup/obstacle inside |
| Collision and navigation are Function contracts; test routes | `reachability` | grid flood fill (0.25 m cells, obstacles grown by the 0.4 m player radius) from the spawn reaches every pickup's trigger |
| Circulation clearance | `clearWidth` | a gap between two solids is either 0 (sealed) or ≥ 1.6 m — no snag pockets |
| No silhouette noise behind pickups / targets | `pickupClearance` | no solid within 1.2 m of a pickup |
| Gameplay-camera readability; the runtime camera is authoritative | `cameraReadability` | the follow camera's sight line (offset 0, 8, 10) to each pickup hits no obstacle |
| Props touch their support (0–5 mm) | `support` | obstacles stand exactly on the floor; decor on y = 0; hovering pickups are a recorded exception |
| Declare symmetry; sparse offset lower-order radial sets | `symmetry` | the decor ring outside the walls is two radial families offset by one sector, every prop facing the room |
| "What is the strangest element?" at every gate | `strangestElement` | the weakest measured check (first failure, else the narrowest passage) |

Pickups keep the exact E1 positions for a seed; obstacles are proposed from the same seeded
stream and kept only while every gate still holds (the job warns when fewer obstacles than the
plan asked for fit). The job's layout summary carries `roomGatesPassed` (2 = Function + Form),
`roomReachable`, `roomNarrowestGapCm` and `roomDecorOrder`. Recorded exceptions: hovering
pickups, asymmetric gameplay obstacles (symmetry declared for decor only), and no primary
arrival (the player spawns in the room centre).

Not claimed (needs renders or a reviewer): ceiling views, wall elevations, BVH clipping on
imported meshes, Boolean openings (arena rooms have none), runtime lightmaps.

## Assets: free only

The skill generates props with **Meshy (paid)** — SINA never calls it (owner rule, 2026-12-25:
no paid services in game building). Rooms use procedural CSG shells and obstacles plus the
CC0 model library already in the builder (`pro_model_3d` slots). Free extensions, in order:

1. The shared CC0 game asset library (separate "game-library" PR: manifest +
   `GET /api/v1/game-library`) — plug its manifest into `look3d.ts` / the `pro_model_3d` slot
   catalog (`backend/src/engine/catalog/library3d.ts`), not into `roomDesign.ts`.
2. SINA's own `sina-3d` Hugging Face Space (`/image_to_3d`, TripoSR-class, free ZeroGPU) for
   one-off props, imported through the same slots after a size/support check.
3. Blender only if it runs headless in CI for free (the UE5 room worker already does; the
   Godot one-prompt path does not need it).

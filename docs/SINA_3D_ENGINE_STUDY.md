# SINA-3D-ENGINE vs the game builder (study, 2026-12-25)

Source: `sina6565/SINA-3D-ENGINE` @ `8585e8d` (the owner's own TypeScript repo, read-only).
Licence: no LICENSE file; the README states "MIT is the intended project license". Every
commit is by the owner's accounts (SAFARPOUR / safarpour65) and the repo bundles no
third-party code or assets, so porting its ideas into AI_Studio_AI is the owner's own code
moving between his repos. Nothing was copied verbatim except where noted.

## What SINA-3D-ENGINE has

| Area | SINA-3D-ENGINE | Game builder today |
|---|---|---|
| Renderer | none of its own — Godot 4 (target), Unity/Unreal as C#/C++ codegen (not compiled) | Godot 4.7.2 web export (Compatibility), pro CC0 look: PBR, sky, AgX, SSAO, fog |
| Physics | Godot `CharacterBody3D` + `move_and_slide`, distance-based triggers | same engine; Area3D pickups, runner position tests |
| Character controller | 8-way move, WASD **and** arrows, face-the-motion (`lerp_angle`), jump | arrows + touch drag, instant velocity, jump; facing via `pro_model_3d face_motion` |
| Vehicle | arcade heading/acceleration/steer-rate model (`physics.vehicle`) | 2D top-down racing only |
| Combat | `combat.hitscan` weapon (range, cooldown, tracer), `destructible` HP | 2D shooter only; no 3D combat |
| Enemies | `enemyChase` steering + contact damage, health, invulnerability, knockback | none in 3D genres |
| Animation | procedural spin/bob; skeletal = **unsupported** (needs rigged assets) | animated CC0 heroes (idle/run/jump/fall/die) |
| Scene model | unified `SceneDef` + component list, `SceneBuilder`, capability manifest per backend (native / emulated / unsupported) and `validateScene` | per-genre vetted templates + zod data plan |
| Agent surface | `OPERATIONS` → generated tool schema, `applyToolCall`, LLM planner with heuristic fallback (EN + FA) | data-plan model + agent tool loop + repair loop |
| Samples | arena (orbs + chasers), 3D platformer, lane runner, checkpoint rally (+ drift), third-person shooter | arena3d, runner3d + 11 2D genres |
| Infra | durable orchestrator, outbox, task-state store, idempotency keys | BullMQ jobs, soak gate, build score |

The engine has **no** renderer, physics solver or skeletal animation of its own; it is a
control plane over Godot. The builder is ahead on look, assets, genres, self-test and soak.

## Ported in this PR

- **Controls (`tools/godot-engine-runner/vetted/player_3d.gd`)**: WASD alongside arrows (the
  SDK binds both), plus ground/air acceleration, coyote time, jump buffer and variable jump
  height. Exported settings and respawn unchanged; the arena self-test teleports, so it is
  unaffected.
- The fight hit fix and room gates in the same PR follow the SDK's own principle of honest,
  measured checks (its `validateScene` refuses unsupported capabilities instead of faking them).

## Findings in SINA-3D-ENGINE (not changed — read-only)

- Same "hit out of reach" class as the fight bug: `_check_damage` hurts the player when an
  enemy is within **1.4 m** centre-to-centre, but enemy box half-width 0.6 + player radius 0.4
  = 1.0 m, so contact damage lands from ~0.4 m away. `_check_fire` accepts a 1.1 m lateral
  miss on 0.9 m-radius drones (0.2 m generous). Suggest measuring against the real shapes.

## Recommended next (each its own PR, free only)

1. `rally3d` genre from the SDK vehicle model (heading, acceleration, steer rate) + CC0 car.
2. Chase enemies + health in `arena3d` (SDK `enemyChase` + damage with real-shape distance).
3. `shooter3d` with the SDK hitscan, reusing the fight fix's active-window + real-range tests.
4. A capability manifest for the builder's genres so the agent can say honestly what a
   prompt asks for that SINA cannot build yet.

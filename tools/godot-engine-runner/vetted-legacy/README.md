# Retired vetted templates

Byte-identical copies of vetted scripts that an older SINA build shipped. They are
never offered to the builder; `GodotGameBuilder.restoreExport` only uses them to
recognise (by content hash) scripts stored on games built before the template
changed, so those games can still be re-exported without being treated as
model-authored code.

| File | Was | Retired |
|---|---|---|
| `game_manager.e1.gd` | `vetted/game_manager.gd` (E1, ASCII-only HUD) | Phase 1 genres (lose text became an export) |
| `side_game_2d.phase1.gd` | `vetted/side_game_2d.gd` (Phase 1) | Phase 2 (a fall during respawn invulnerability now always respawns; found by the soak test) |

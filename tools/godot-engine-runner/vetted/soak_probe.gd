# SINA vetted template: soak probe (quality gate), added to every generated game.
#
# Inert in normal play. Only when the game is started with
# "-- --sina-soak" (the build's soak gate, after the self-test) it:
#   - plays the game with seeded random + scripted inputs for a bounded number
#     of physics frames (keyboard actions, and touches on the on-screen buttons),
#   - restarts the game from the end screen through the real restart path,
#   - checks every frame that players (and shooter enemies) have finite
#     positions and stay inside the level bounds, that the game keeps making
#     progress (movement or score/lives/health changes), and that no physics
#     frame stalls,
#   - prints SINA_SOAK_PASS or SINA_SOAK_FAIL reason=... plus SINA_SOAK_STATS.
# The server additionally fails the soak on any engine/script error in the log.
# State survives scene reloads through static variables.
extends Node

@export var genre: String = "arena3d"
@export var bounds_min: Vector3 = Vector3(-100000, -100000, -100000)
@export var bounds_max: Vector3 = Vector3(100000, 100000, 100000)
## Movement smaller than this (px in 2D, m in 3D) counts as "not moving".
@export var still_epsilon: float = 6.0
@export var softlock_seconds: float = 8.0
@export var stall_ms: float = 250.0
@export var restart_after_seconds: float = 1.2

const ACTIONS := ["ui_left", "ui_right", "ui_up", "ui_down", "ui_accept", "sina_fire"]

static var s_started := false
static var s_done := false
static var s_seed := 1
static var s_target := 1800
static var s_frame := 0
static var s_restarts := 0
static var s_wins := 0
static var s_losses := 0
static var s_touches := 0
static var s_max_us := 0
static var s_stalls := 0
static var s_last_us := 0
static var s_rng: RandomNumberGenerator = null
static var s_shots := 0
static var s_shots_enabled := false

var _active := false
var _gm: Node = null
var _seg_left := 0
var _seg_frame := 0
var _seg_actions: Array = []
var _seg_jump := false
var _seg_tap_every := 0
var _touch_pos := Vector2.ZERO
var _touching := false
var _anchor := Vector3.ZERO
var _has_anchor := false
var _anchor_frame := 0
var _progress := ""
var _finished_frame := -1
var _restart_sent := false

func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	if not args.has("--sina-soak"):
		set_physics_process(false)
		return
	_active = true
	process_physics_priority = -100
	if not s_started:
		s_started = true
		for arg in args:
			var a := str(arg)
			if a.begins_with("--sina-soak-seed="):
				s_seed = maxi(1, int(a.get_slice("=", 1)))
			elif a.begins_with("--sina-soak-frames="):
				s_target = clampi(int(a.get_slice("=", 1)), 60, 3000)
			elif a == "--sina-soak-shots":
				s_shots_enabled = true
		s_rng = RandomNumberGenerator.new()
		s_rng.seed = s_seed
		print("SINA_SOAK_START genre=%s seed=%d frames=%d" % [genre, s_seed, s_target])
	else:
		s_restarts += 1
	s_last_us = 0
	_anchor_frame = s_frame

func _v3(value) -> Vector3:
	if value is Vector2:
		return Vector3((value as Vector2).x, (value as Vector2).y, 0.0)
	if value is Vector3:
		return value as Vector3
	return Vector3.ZERO

func _release_all() -> void:
	for action in ACTIONS:
		if InputMap.has_action(action):
			Input.action_release(action)
	if _touching:
		_touch(false)

func _touch(pressed: bool) -> void:
	var ev := InputEventScreenTouch.new()
	ev.index = 0
	ev.position = _touch_pos
	ev.pressed = pressed
	Input.parse_input_event(ev)
	_touching = pressed

## A real screen tap (the flyer flaps and restarts on touch, not on actions).
func _tap() -> void:
	var size := get_viewport().get_visible_rect().size
	for pressed in [true, false]:
		var ev := InputEventScreenTouch.new()
		ev.index = 1
		ev.position = size * 0.5
		ev.pressed = pressed
		Input.parse_input_event(ev)

func _fail(reason: String) -> void:
	if s_done:
		return
	s_done = true
	_release_all()
	_stats()
	print("SINA_SOAK_FAIL reason=%s frame=%d" % [reason, s_frame])
	get_tree().quit(0)

func _stats() -> void:
	print("SINA_SOAK_STATS genre=%s seed=%d frames=%d restarts=%d wins=%d losses=%d touches=%d max_frame_ms=%.1f stalls=%d" % [
		genre, s_seed, s_frame, s_restarts, s_wins, s_losses, s_touches, s_max_us / 1000.0, s_stalls])

func _new_segment() -> void:
	_release_all()
	_seg_frame = 0
	_seg_actions = []
	_seg_jump = false
	_seg_tap_every = 0
	_seg_left = s_rng.randi_range(12, 60)
	var opening := s_frame < 120
	# Touch the on-screen buttons now and then (mobile path).
	if not opening and s_rng.randf() < 0.18:
		var buttons := get_tree().get_nodes_in_group("sina_touch")
		if not buttons.is_empty():
			var b := buttons[s_rng.randi_range(0, buttons.size() - 1)] as Control
			if b != null:
				_touch_pos = b.get_global_rect().get_center()
				_touch(true)
				s_touches += 1
				return
	match genre:
		"platformer2d":
			var r := s_rng.randf()
			if opening or r < 0.6:
				_seg_actions.append("ui_right")
			elif r < 0.78:
				_seg_actions.append("ui_left")
			_seg_jump = opening or s_rng.randf() < 0.5
		"runner2d":
			_seg_jump = opening or s_rng.randf() < 0.6
		"racing2d":
			# The car accelerates by itself: steer left/right at random, brake now and then.
			var steer := s_rng.randf()
			if steer < 0.35:
				_seg_actions.append("ui_left")
			elif steer < 0.7:
				_seg_actions.append("ui_right")
			if not opening and s_rng.randf() < 0.1:
				_seg_actions.append("ui_down")
		"runner3d":
			# Lane runner: one lane change (or none) per segment, then a jump or a slide now and then. Crashes are expected; the end screen restarts.
			var lane_roll := s_rng.randf()
			if lane_roll < 0.3:
				_seg_actions.append("ui_left")
			elif lane_roll < 0.6:
				_seg_actions.append("ui_right")
			var move_roll := s_rng.randf()
			if move_roll < 0.35:
				_seg_actions.append("ui_up")
			elif move_roll < 0.55 and not opening:
				_seg_actions.append("ui_down")
		"flyer2d":
			# Tap-to-flap: a flap every 14..34 frames (sometimes none, so the flyer also falls and loses lives).
			_seg_tap_every = 0 if (not opening and s_rng.randf() < 0.12) else s_rng.randi_range(14, 34)
		"topdown_shooter2d":
			var dirs := [[], ["ui_left"], ["ui_right"], ["ui_up"], ["ui_down"], ["ui_left", "ui_up"], ["ui_right", "ui_up"], ["ui_left", "ui_down"], ["ui_right", "ui_down"]]
			_seg_actions = (dirs[s_rng.randi_range(1 if opening else 0, dirs.size() - 1)] as Array).duplicate()
			if (opening or s_rng.randf() < 0.75) and InputMap.has_action("sina_fire"):
				_seg_actions.append("sina_fire")
		_:
			var dirs3 := [["ui_up"], ["ui_down"], ["ui_left"], ["ui_right"], ["ui_left", "ui_up"], ["ui_right", "ui_up"], ["ui_left", "ui_down"], ["ui_right", "ui_down"]]
			_seg_actions = (dirs3[0 if opening else s_rng.randi_range(0, dirs3.size() - 1)] as Array).duplicate()
			_seg_jump = s_rng.randf() < 0.3

## A real screen tap at an arbitrary screen position (the match-3 board takes taps on cells, index 0).
func _tap_at(pos: Vector2) -> void:
	for pressed in [true, false]:
		var ev := InputEventScreenTouch.new()
		ev.index = 0
		# Input events are in window pixels; positions here are viewport (canvas) coordinates.
		ev.position = get_viewport().get_final_transform() * pos
		ev.pressed = pressed
		Input.parse_input_event(ev)

## Match-3: every ~25 frames, while the board is idle, tap two neighbouring gems through the real touch path.
## 65 % of the moves are the game's own best swap (so the soak also cascades, wins and loses), the rest are random
## neighbour pairs (invalid swaps swap back, which exercises that path too).
func _drive_match3() -> void:
	_seg_frame += 1
	if _seg_frame % 25 != 0 or _gm == null:
		return
	if int(_gm.get("_phase")) != 0:
		return
	var cols := int(_gm.get("cols"))
	var rows := int(_gm.get("rows"))
	var cell := float(_gm.get("_cell"))
	var origin := _gm.get("_origin") as Vector2
	if cols < 2 or rows < 2 or cell <= 0.0:
		return
	var a := Vector2i(s_rng.randi_range(0, cols - 1), s_rng.randi_range(0, rows - 1))
	var b := a + (Vector2i(1, 0) if a.x < cols - 1 else Vector2i(-1, 0))
	if s_rng.randf() < 0.65:
		var best = _gm.call("_best_move")
		if best is Dictionary and int((best as Dictionary)["gain"]) > 0:
			a = (best as Dictionary)["a"]
			b = (best as Dictionary)["b"]
	var xf: Transform2D = (_gm as CanvasItem).get_global_transform_with_canvas()
	_tap_at(xf * (origin + (Vector2(a) + Vector2(0.5, 0.5)) * cell))
	_tap_at(xf * (origin + (Vector2(b) + Vector2(0.5, 0.5)) * cell))
	s_touches += 2

## Quiz: every ~30 frames, while a question is open, tap one of the four answer buttons through the real touch path.
## 60 % of the taps hit the right answer (so the soak also finishes and wins), the rest a random button; roughly one
## question in ten is left alone so the timeout path runs too.
func _drive_quiz() -> void:
	_seg_frame += 1
	if _seg_frame % 30 != 0 or _gm == null:
		return
	if float(_gm.get("_feedback")) > 0.0:
		return
	var buttons = _gm.get("_buttons")
	var questions = _gm.get("_questions")
	var index := int(_gm.get("_index"))
	if not (buttons is Array) or not (questions is Array) or index >= (questions as Array).size() or (buttons as Array).size() < 4:
		return
	if s_rng.randf() < 0.1:
		return
	var pick := s_rng.randi_range(0, 3)
	if s_rng.randf() < 0.6:
		pick = int(((questions as Array)[index] as Dictionary)["correct"])
	var b := (buttons as Array)[pick] as Button
	if b.disabled or not b.is_visible_in_tree():
		return
	_tap_at(b.get_global_rect().get_center())
	s_touches += 1

## Tower defense: every ~20 frames tap the board through the real touch path. Mostly builds on a free slot (random, so
## coverage varies) while gold allows, otherwise upgrades a random tower; one tap in eight lands on a random board cell
## (invalid taps must be harmless). Towers are tapped in viewport coordinates (the board node sits at `position`).
func _drive_td() -> void:
	_seg_frame += 1
	if _seg_frame % 20 != 0 or _gm == null:
		return
	var cols := int(_gm.get("cols"))
	var rows := int(_gm.get("rows"))
	var slots = _gm.get("_slots")
	var towers = _gm.get("_towers")
	if cols < 1 or rows < 1 or not (slots is Array) or not (towers is Dictionary):
		return
	var cell: Vector2i
	if s_rng.randf() < 0.125:
		cell = Vector2i(s_rng.randi_range(0, cols - 1), s_rng.randi_range(0, rows - 1))
	else:
		var free := []
		for sl in (slots as Array):
			if not (towers as Dictionary).has(sl):
				free.append(sl)
		if not free.is_empty() and int(_gm.get("gold")) >= int(_gm.get("tower_cost")):
			cell = free[s_rng.randi_range(0, free.size() - 1)]
		elif not (towers as Dictionary).is_empty():
			var keys := (towers as Dictionary).keys()
			cell = keys[s_rng.randi_range(0, keys.size() - 1)]
		else:
			return
	var centre: Vector2 = _gm.call("_center", cell)
	_tap_at((_gm as Node2D).position + centre)
	s_touches += 1

## Sliding puzzle: every ~20 frames tap a tile through the real touch path. Seven taps in eight land on a tile in the
## gap's row or column (the game slides the whole run); one in eight lands on a random cell (taps that do nothing must be
## harmless). The move limit ends most runs as a loss, so the end-screen restart path runs too.
func _drive_slide() -> void:
	_seg_frame += 1
	if _seg_frame % 20 != 0 or _gm == null:
		return
	var n := int(_gm.get("size"))
	var cell := float(_gm.get("_cell"))
	var origin := _gm.get("_origin") as Vector2
	var tiles = _gm.get("_tiles")
	if n < 2 or cell <= 0.0 or not (tiles is Array) or (tiles as Array).size() != n * n:
		return
	var gap := (tiles as Array).find(0)
	if gap < 0:
		return
	var gc := Vector2i(gap % n, floori(float(gap) / float(n)))
	var target := Vector2i(s_rng.randi_range(0, n - 1), s_rng.randi_range(0, n - 1))
	if s_rng.randf() >= 0.125:
		var along := s_rng.randi_range(0, n - 1)
		target = Vector2i(along, gc.y) if s_rng.randf() < 0.5 else Vector2i(gc.x, along)
	var xf: Transform2D = (_gm as CanvasItem).get_global_transform_with_canvas()
	_tap_at(xf * (origin + (Vector2(target) + Vector2(0.5, 0.5)) * cell))
	s_touches += 1

## Maze: every ~6 frames tap beside the player (the game reads the larger axis of the tap offset as the direction)
## through the real touch path. 65 % of the taps follow the game's own shortest route (so the soak also reaches the
## exit and wins), the rest go in a random direction (walls block them: bumping must be harmless; wandering also
## burns the step limit, so the end-screen restart path runs for losses too).
func _drive_maze() -> void:
	_seg_frame += 1
	if _seg_frame % 6 != 0 or _gm == null:
		return
	var cols := int(_gm.get("cols"))
	var cell := float(_gm.get("_cell"))
	var origin := _gm.get("_origin") as Vector2
	var player := int(_gm.get("_player"))
	if cols < 2 or cell <= 0.0:
		return
	var here := Vector2i(player % cols, player / cols)
	var dir := Vector2i(s_rng.randi_range(0, 1) * 2 - 1, 0)
	if s_rng.randf() < 0.5:
		dir = Vector2i(0, s_rng.randi_range(0, 1) * 2 - 1)
	if s_rng.randf() < 0.65:
		var route = _gm.call("_shortest", player, int(_gm.get("_exit")))
		if route is Array and not (route as Array).is_empty():
			var nxt := int((route as Array)[0])
			dir = Vector2i(nxt % cols, nxt / cols) - here
	var xf: Transform2D = (_gm as CanvasItem).get_global_transform_with_canvas()
	_tap_at(xf * (origin + (Vector2(here) + Vector2(0.5, 0.5)) * cell + Vector2(dir) * cell * 0.9))
	s_touches += 1

## Memory pairs: every ~12 frames tap a random card through the real touch path (taps on face-up cards, during the
## mismatch pause or off the board must be harmless). The turn limit ends most runs, so the restart path runs too.
func _drive_memory() -> void:
	_seg_frame += 1
	if _seg_frame % 12 != 0 or _gm == null:
		return
	var cols := int(_gm.get("cols"))
	var rows := int(_gm.get("rows"))
	var cell := float(_gm.get("_cell"))
	var origin := _gm.get("_origin") as Vector2
	if cols < 2 or rows < 2 or cell <= 0.0:
		return
	var target := Vector2i(s_rng.randi_range(0, cols - 1), s_rng.randi_range(0, rows - 1))
	var xf: Transform2D = (_gm as CanvasItem).get_global_transform_with_canvas()
	_tap_at(xf * (origin + (Vector2(target) + Vector2(0.5, 0.5)) * cell))
	s_touches += 1

func _drive() -> void:
	if genre == "memory_pairs":
		_drive_memory()
		return
	if genre == "match3":
		_drive_match3()
		return
	if genre == "quiz":
		_drive_quiz()
		return
	if genre == "tower_defense2d":
		_drive_td()
		return
	if genre == "slide_puzzle":
		_drive_slide()
		return
	if genre == "maze":
		_drive_maze()
		return
	if _seg_left <= 0:
		_new_segment()
	_seg_left -= 1
	_seg_frame += 1
	for action in _seg_actions:
		Input.action_press(action)
	if _seg_tap_every > 0 and _seg_frame % _seg_tap_every == 1:
		_tap()
	if _seg_jump:
		if _seg_frame % 20 < 10:
			Input.action_press("ui_accept")
		else:
			Input.action_release("ui_accept")

func _out_of_bounds(p: Vector3) -> bool:
	return p.x < bounds_min.x or p.y < bounds_min.y or p.z < bounds_min.z or p.x > bounds_max.x or p.y > bounds_max.y or p.z > bounds_max.z

func _check_bodies() -> bool:
	for node in get_tree().get_nodes_in_group("player"):
		if not (node is Node2D or node is Node3D):
			continue
		var p := _v3(node.get("global_position"))
		if not p.is_finite():
			_fail("nan_position node=%s" % node.name)
			return false
		var v := _v3(node.get("velocity"))
		if not v.is_finite():
			_fail("nan_velocity node=%s" % node.name)
			return false
		if _out_of_bounds(p):
			_fail("out_of_bounds node=%s pos=(%d,%d,%d)" % [node.name, int(p.x), int(p.y), int(p.z)])
			return false
	if _gm != null and genre == "topdown_shooter2d":
		var enemies = _gm.get("_enemies")
		if enemies is Array:
			for e in enemies:
				if e is Dictionary and (e as Dictionary).has("pos"):
					var ep := _v3((e as Dictionary)["pos"])
					if not ep.is_finite():
						_fail("nan_enemy_position")
						return false
					if _out_of_bounds(ep):
						_fail("enemy_out_of_bounds pos=(%d,%d)" % [int(ep.x), int(ep.y)])
						return false
	return true

func _progress_key() -> String:
	if _gm == null:
		return ""
	var parts := []
	for key in ["collected", "kills", "score", "wave", "lives", "health", "moves_left", "_index", "gold", "pickups", "moves_used", "steps_used", "gems_found", "turns_used", "pairs_found"]:
		var value = _gm.get(key)
		if value != null:
			parts.append(str(value))
	# Tower defense is timer-driven: enemies spawning and walking along the path is progress too (kills and gold only change once towers are in range).
	if genre == "tower_defense2d":
		var enemies = _gm.get("_enemies")
		if enemies is Array:
			var walked := 0.0
			for e in (enemies as Array):
				if e is Dictionary:
					walked += float((e as Dictionary).get("d", 0.0))
			parts.append("%d:%d" % [(enemies as Array).size(), int(walked / 20.0)])
		parts.append(str(_gm.get("_to_spawn")))
		parts.append(str(_gm.get("_in_wave")))
	return ",".join(parts)

func _player_pos() -> Vector3:
	var players := get_tree().get_nodes_in_group("player")
	if players.is_empty():
		# The racing game draws its own car: its position is the game's `_pos`.
		if _gm != null and genre == "racing2d":
			return _v3(_gm.get("_pos"))
		return Vector3.ZERO
	return _v3(players[0].get("global_position"))

func _did_win() -> bool:
	if _gm == null:
		return false
	var won = _gm.get("won")
	if won != null:
		return bool(won)
	if genre == "runner3d":
		return not bool(_gm.get("crashed"))
	if genre == "topdown_shooter2d":
		return int(_gm.get("health")) > 0
	return int(_gm.get("collected")) >= int(_gm.get("total"))

func _screenshot() -> void:
	# The server passes --sina-soak-shots only when the engine runs with a real
	# renderer; headless runs (dummy renderer) have no framebuffer to read.
	if not s_shots_enabled:
		if s_shots == 0:
			print("SINA_SOAK_SHOTS skipped reason=headless_renderer")
		s_shots += 1
		return
	var tex := get_viewport().get_texture()
	var img: Image = tex.get_image() if tex != null else null
	if img == null or img.is_empty():
		print("SINA_SOAK_SHOTS skipped reason=no_framebuffer")
		s_shots += 1
		return
	var file := "user://sina_soak_%d.png" % s_shots
	if img.save_png(file) == OK:
		print("SINA_SOAK_SHOT %s" % file)
	s_shots += 1

func _physics_process(_delta: float) -> void:
	if not _active or s_done:
		return
	s_frame += 1
	var now := Time.get_ticks_usec()
	if s_last_us > 0:
		var dt := now - s_last_us
		if dt > s_max_us:
			s_max_us = dt
		if dt > int(stall_ms * 1000.0):
			s_stalls += 1
			_fail("physics_stall frame_ms=%.1f" % (dt / 1000.0))
			return
	s_last_us = now
	if _gm == null:
		_gm = get_tree().get_first_node_in_group("game_manager")
		if _gm == null and s_frame > 30:
			_fail("no_game_manager")
			return
	if not _check_bodies():
		return
	for mark in [0.25, 0.5, 0.9]:
		if s_frame == int(s_target * mark):
			_screenshot()
	if s_frame >= s_target:
		s_done = true
		_release_all()
		_stats()
		print("SINA_SOAK_PASS genre=%s frames=%d restarts=%d" % [genre, s_frame, s_restarts])
		get_tree().quit(0)
		return
	var finished := _gm != null and bool(_gm.get("finished"))
	# The lane runner ends a run either by reaching the finish (finished) or by hitting an obstacle (crashed).
	if not finished and genre == "runner3d" and _gm != null and bool(_gm.get("crashed")):
		finished = true
	if finished:
		if _finished_frame < 0:
			_finished_frame = s_frame
			_release_all()
			if _did_win():
				s_wins += 1
			else:
				s_losses += 1
		var waited := s_frame - _finished_frame
		if waited >= int(restart_after_seconds * 60.0) and not _restart_sent:
			_restart_sent = true
			if genre == "flyer2d" or genre == "racing2d" or genre == "match3" or genre == "quiz" or genre == "tower_defense2d" or genre == "slide_puzzle" or genre == "maze" or genre == "memory_pairs":
				_tap()
			else:
				var ev := InputEventAction.new()
				ev.action = "ui_accept"
				ev.pressed = true
				Input.parse_input_event(ev)
		elif waited >= int((restart_after_seconds + 5.0) * 60.0):
			_fail("restart_did_not_reload")
		return
	# The racing game waits for a tap or key press at the start line (and again after each restart).
	if genre == "racing2d" and _gm != null and bool(_gm.get("_waiting")):
		if s_frame % 20 == 1:
			_tap()
		return
	_drive()
	var p := _player_pos()
	var key := _progress_key()
	if not _has_anchor or p.distance_to(_anchor) > still_epsilon or key != _progress:
		_has_anchor = true
		_anchor = p
		_progress = key
		_anchor_frame = s_frame
	elif s_frame - _anchor_frame > int(softlock_seconds * 60.0):
		_fail("softlock no_progress_for=%ds pos=(%d,%d,%d)" % [int(softlock_seconds), int(p.x), int(p.y), int(p.z)])

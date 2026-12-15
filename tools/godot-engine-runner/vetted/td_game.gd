# SINA vetted template: tower defense (grid, path, towers, waves, economy,
# HUD and headless self-test) for the tower_defense2d genre.
#
# Enemies walk a path generated and checked by SINA's TypeScript from the top
# of the board to the bottom. Tap an empty build slot next to the path to
# build a tower (it fires at the enemy furthest along within range); tap a
# tower to upgrade it. Kills and cleared waves earn gold; every enemy that
# gets through costs a life. Survive every wave to win.
#
# Keyboard: arrows move the cursor, Space / Enter builds or upgrades.
# The board is a fixed 720 x 1280 world centred on any screen.
#
# Headless self-test ("-- --sina-autotest"): an autopilot spends gold the
# same way a player can (best-covering free slot first, then upgrades) and
# the game runs at triple speed. SINA_AUTOTEST_PASS is printed when every
# wave is survived.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var path_cells: String = "3:0,3:1"
@export var slot_cells: String = ""
@export var cols: int = 8
@export var rows: int = 12
@export var cell: float = 80.0
@export var waves: int = 5
@export var lives: int = 10
@export var start_gold: int = 120
@export var tower_cost: int = 50
@export var upgrade_cost: int = 70
@export var enemy_hp: int = 3
@export var enemy_speed: float = 70.0
@export var wave_size: int = 6
@export var kill_gold: int = 8
@export var wave_gold: int = 25
@export var ground_color: Color = Color(0.2, 0.35, 0.25)
@export var path_color: Color = Color(0.55, 0.45, 0.3)
@export var tower_color: Color = Color(0.3, 0.6, 1)
@export var enemy_color: Color = Color(1, 0.35, 0.4)
@export var shot_color: Color = Color(1, 0.95, 0.5)
@export var gold_word: String = "Gold"
@export var wave_word: String = "Wave"
@export var lives_word: String = "Lives"
@export var build_hint: String = "Tap a free square next to the path to build"
@export var win_text: String = "You win!"
@export var lose_text: String = "Game over"
@export var restart_hint: String = "Press Enter or tap to play again"

const WORLD := Vector2(720, 1280)
const BOARD_TOP := 200.0
const RANGE_CELLS := [2.2, 2.5, 2.8]
const DAMAGE := [1, 2, 3]
const FIRE_TIME := [0.55, 0.45, 0.35]

var gold := 0
var wave := 0
var finished := false
var won := false
var leaks := 0
var kills := 0
var _path: Array[Vector2i] = []
var _waypoints: Array[Vector2] = []
var _path_len := 0.0
var _slots: Array[Vector2i] = []
var _towers := {} # Vector2i -> {"level", "cool"}
var _enemies: Array[Dictionary] = []
var _shots: Array[Dictionary] = []
var _to_spawn := 0
var _spawn_timer := 0.0
var _break := 3.0
var _in_wave := false
var _cursor := Vector2i(0, 0)
var _show_cursor := false
var _origin := Vector2.ZERO
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _hint_time := 4.0

func _ready() -> void:
	add_to_group("game_manager")
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	_path = _parse_cells(path_cells)
	_slots = _parse_cells(slot_cells)
	_origin = Vector2((WORLD.x - cols * cell) / 2.0, BOARD_TOP)
	if _path.size() >= 2:
		_waypoints.append(_center(_path[0]) - Vector2(0, cell))
		for c in _path:
			_waypoints.append(_center(c))
		_waypoints.append(_center(_path[_path.size() - 1]) + Vector2(0, cell))
	for i in range(1, _waypoints.size()):
		_path_len += _waypoints[i - 1].distance_to(_waypoints[i])
	gold = start_gold
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	if _autotest:
		Engine.time_scale = 3.0
	if _message != null:
		_message.text = "" if _autotest else build_hint
	_update_hud()
	print("SINA_GAME_READY genre=tower_defense2d path=%d slots=%d waves=%d lives=%d" % [_path.size(), _slots.size(), waves, lives])

func _parse_cells(text: String) -> Array[Vector2i]:
	var out: Array[Vector2i] = []
	for part in text.split(",", false):
		var xy := part.split(":")
		if xy.size() == 2:
			out.append(Vector2i(int(xy[0]), int(xy[1])))
	return out

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

func _center(c: Vector2i) -> Vector2:
	return _origin + (Vector2(c) + Vector2(0.5, 0.5)) * cell

func _range_of(level: int) -> float:
	return float(RANGE_CELLS[level - 1]) * cell

# ---------- economy ----------

func _coverage(c: Vector2i, level: int) -> int:
	var count := 0
	var p := _center(c)
	for pc in _path:
		if p.distance_to(_center(pc)) <= _range_of(level):
			count += 1
	return count

func _act_on(c: Vector2i) -> bool:
	if finished:
		return false
	if _towers.has(c):
		var t: Dictionary = _towers[c]
		var level := int(t["level"])
		var cost := upgrade_cost + (level - 1) * 20
		if level < 3 and gold >= cost:
			gold -= cost
			get_tree().call_group("sina_media", "play", "click")
			t["level"] = level + 1
			_update_hud()
			return true
		return false
	if _slots.has(c) and gold >= tower_cost:
		gold -= tower_cost
		get_tree().call_group("sina_media", "play", "click")
		_towers[c] = {"level": 1, "cool": 0.0}
		_update_hud()
		if _message != null and _message.text == build_hint:
			_message.text = ""
		return true
	return false

func _autopilot() -> void:
	# New towers on the best-covering free slots first (up to 7), then upgrades.
	if _towers.size() < 7 and gold >= tower_cost:
		var best := Vector2i(-1, -1)
		var best_cov := -1
		for s in _slots:
			if _towers.has(s):
				continue
			var cov := _coverage(s, 1)
			if cov > best_cov:
				best_cov = cov
				best = s
		if best.x >= 0:
			_act_on(best)
			return
	var up := Vector2i(-1, -1)
	var up_cov := -1
	for key in _towers.keys():
		var c: Vector2i = key
		var level := int(_towers[c]["level"])
		if level < 3 and gold >= upgrade_cost + (level - 1) * 20:
			var cov := _coverage(c, level)
			if cov > up_cov:
				up_cov = cov
				up = c
	if up.x >= 0:
		_act_on(up)

# ---------- frame ----------

func _physics_process(delta: float) -> void:
	_frames += 1
	position = Vector2(floorf((get_viewport_rect().size.x - WORLD.x) / 2.0), floorf((get_viewport_rect().size.y - WORLD.y) / 2.0))
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _autotest and _frames > 3550:
		_autotest_fail("frame budget used up at wave %d" % (wave + 1))
		return
	if _autotest:
		_autopilot()
	if _hint_time > 0.0:
		_hint_time -= delta
	if _to_spawn == 0 and _enemies.is_empty():
		if _in_wave:
			_in_wave = false
			if wave >= waves:
				_finish(true)
				return
			gold += wave_gold
			_break = 4.0
		else:
			_break -= delta
			if _break <= 0.0:
				wave += 1
				_in_wave = true
				_to_spawn = wave_size + 2 * (wave - 1)
				_spawn_timer = 0.0
				print("SINA_TD_WAVE %d enemies=%d hp=%d gold=%d towers=%d" % [wave, _to_spawn, enemy_hp + wave - 1, gold, _towers.size()])
	if _to_spawn > 0:
		_spawn_timer -= delta
		if _spawn_timer <= 0.0:
			_spawn_timer = 0.9
			_to_spawn -= 1
			var hp := enemy_hp + wave - 1
			_enemies.append({"d": 0.0, "hp": hp, "max": hp, "speed": enemy_speed + 5.0 * (wave - 1), "hit": 0.0})
	_move_enemies(delta)
	_fire(delta)
	var keep: Array[Dictionary] = []
	for s in _shots:
		s["t"] = float(s["t"]) - delta
		if float(s["t"]) > 0.0:
			keep.append(s)
	_shots = keep
	_update_hud()
	queue_redraw()

func _pos_at(d: float) -> Vector2:
	var left := d
	for i in range(1, _waypoints.size()):
		var seg := _waypoints[i - 1].distance_to(_waypoints[i])
		if left <= seg:
			return _waypoints[i - 1].lerp(_waypoints[i], left / maxf(0.001, seg))
		left -= seg
	return _waypoints[_waypoints.size() - 1]

func _move_enemies(delta: float) -> void:
	var keep: Array[Dictionary] = []
	for e in _enemies:
		e["d"] = float(e["d"]) + float(e["speed"]) * delta
		e["hit"] = maxf(0.0, float(e["hit"]) - delta)
		if float(e["d"]) >= _path_len:
			leaks += 1
			lives -= 1
			get_tree().call_group("sina_media", "play", "hit")
			if lives <= 0:
				lives = 0
				_finish(false)
				return
			continue
		keep.append(e)
	_enemies = keep

func _fire(delta: float) -> void:
	for key in _towers.keys():
		var c: Vector2i = key
		var t: Dictionary = _towers[c]
		t["cool"] = float(t["cool"]) - delta
		if float(t["cool"]) > 0.0:
			continue
		var level := int(t["level"])
		var p := _center(c)
		var target := -1
		var best_d := -1.0
		for i in range(_enemies.size()):
			var e: Dictionary = _enemies[i]
			if float(e["d"]) > best_d and p.distance_to(_pos_at(float(e["d"]))) <= _range_of(level):
				best_d = float(e["d"])
				target = i
		if target < 0:
			continue
		t["cool"] = FIRE_TIME[level - 1]
		var hit: Dictionary = _enemies[target]
		hit["hp"] = int(hit["hp"]) - int(DAMAGE[level - 1])
		hit["hit"] = 0.1
		_shots.append({"from": p, "to": _pos_at(float(hit["d"])), "t": 0.08})
		get_tree().call_group("sina_media", "play", "shoot")
		if int(hit["hp"]) <= 0:
			_enemies.remove_at(target)
			kills += 1
			get_tree().call_group("sina_media", "play", "explosion")
			gold += kill_gold

func _finish(did_win: bool) -> void:
	finished = true
	won = did_win
	_end_time = 0.0
	Engine.time_scale = 1.0
	if _message != null:
		_message.text = (win_text if did_win else lose_text) + "\n" + restart_hint
	_update_hud()
	get_tree().call_group("sina_media", "play", "win" if did_win else "lose")
	print("SINA_GAME_%s waves=%d kills=%d leaks=%d" % ["WIN" if did_win else "LOSE", wave, kills, leaks])
	if _autotest:
		if did_win:
			print("SINA_AUTOTEST_PASS genre=tower_defense2d waves=%d kills=%d leaks=%d towers=%d frames=%d" % [waves, kills, leaks, _towers.size(), _frames])
			get_tree().quit(0)
		else:
			_autotest_fail("lost every life at wave %d (kills=%d)" % [wave, kills])

func _autotest_fail(reason: String) -> void:
	finished = true
	Engine.time_scale = 1.0
	print("SINA_AUTOTEST_FAIL genre=tower_defense2d %s" % reason)
	get_tree().quit(0)

# ---------- input ----------

func _input(event: InputEvent) -> void:
	var tap_pos := Vector2.INF
	if event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed:
		tap_pos = (event as InputEventScreenTouch).position
	elif event is InputEventMouseButton and (event as InputEventMouseButton).pressed and event.device != InputEvent.DEVICE_ID_EMULATION and (event as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
		tap_pos = (event as InputEventMouseButton).position
	if finished:
		if _end_time >= 0.8 and (tap_pos != Vector2.INF or event.is_action_pressed("ui_accept")):
			get_tree().reload_current_scene()
		return
	if _autotest:
		return
	if tap_pos != Vector2.INF:
		_show_cursor = false
		var q := (tap_pos - position - _origin) / cell
		var c := Vector2i(int(floor(q.x)), int(floor(q.y)))
		if c.x >= 0 and c.y >= 0 and c.x < cols and c.y < rows:
			_cursor = c
			_act_on(c)
		return
	if event is InputEventKey and (event as InputEventKey).pressed:
		_show_cursor = true
		if event.is_action_pressed("ui_left"):
			_cursor.x = maxi(0, _cursor.x - 1)
		elif event.is_action_pressed("ui_right"):
			_cursor.x = mini(cols - 1, _cursor.x + 1)
		elif event.is_action_pressed("ui_up"):
			_cursor.y = maxi(0, _cursor.y - 1)
		elif event.is_action_pressed("ui_down"):
			_cursor.y = mini(rows - 1, _cursor.y + 1)
		elif event.is_action_pressed("ui_accept") or (event as InputEventKey).keycode == KEY_SPACE:
			_act_on(_cursor)

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s" % [gold_word, _n(gold)]
	if _status != null:
		_status.text = "%s  %s / %s    %s  %s" % [wave_word, _n(maxi(wave, 1)), _n(waves), lives_word, _n(lives)]

# ---------- drawing ----------

func _draw() -> void:
	var view := get_viewport_rect().size
	draw_rect(Rect2(-position, view), ground_color.darkened(0.25))
	draw_rect(Rect2(_origin - Vector2(10, 10), Vector2(cols, rows) * cell + Vector2(20, 20)), ground_color)
	for y in range(rows):
		for x in range(cols):
			if (x + y) % 2 == 0:
				draw_rect(Rect2(_origin + Vector2(x, y) * cell, Vector2(cell, cell)), Color(1, 1, 1, 0.03))
	for i in range(1, _waypoints.size()):
		draw_line(_waypoints[i - 1], _waypoints[i], path_color, cell * 0.78)
		draw_circle(_waypoints[i], cell * 0.39, path_color)
	for i in range(1, _waypoints.size()):
		draw_line(_waypoints[i - 1], _waypoints[i], path_color.lightened(0.15), 4.0)
	for s in _slots:
		if not _towers.has(s):
			var r := Rect2(_origin + Vector2(s) * cell + Vector2(10, 10), Vector2(cell - 20, cell - 20))
			draw_rect(r, Color(1, 1, 1, 0.08 if gold < tower_cost else 0.16))
			draw_rect(r, Color(1, 1, 1, 0.25), false, 2.0)
	for key in _towers.keys():
		var c: Vector2i = key
		var level := int(_towers[c]["level"])
		var p := _center(c)
		draw_circle(p, cell * 0.36, tower_color.darkened(0.35))
		draw_circle(p, cell * (0.22 + 0.04 * level), tower_color)
		for k in range(level):
			draw_circle(p + Vector2(-12 + 12 * k, cell * 0.3), 4.0, Color(1, 1, 1))
	for e in _enemies:
		var p := _pos_at(float(e["d"]))
		var col := enemy_color if float(e["hit"]) <= 0.0 else Color(1, 1, 1)
		draw_circle(p, cell * 0.24, col)
		draw_circle(p + Vector2(-6, -4), 4.0, Color(0, 0, 0))
		draw_circle(p + Vector2(6, -4), 4.0, Color(0, 0, 0))
		var frac := clampf(float(e["hp"]) / maxf(1.0, float(e["max"])), 0.0, 1.0)
		draw_rect(Rect2(p + Vector2(-20, -cell * 0.38), Vector2(40, 6)), Color(0, 0, 0, 0.6))
		draw_rect(Rect2(p + Vector2(-20, -cell * 0.38), Vector2(40 * frac, 6)), Color(0.4, 1, 0.5))
	for s in _shots:
		draw_line(s["from"], s["to"], shot_color, 4.0)
	if _show_cursor:
		draw_rect(Rect2(_origin + Vector2(_cursor) * cell + Vector2(2, 2), Vector2(cell - 4, cell - 4)), Color(1, 1, 1, 0.9), false, 3.0)

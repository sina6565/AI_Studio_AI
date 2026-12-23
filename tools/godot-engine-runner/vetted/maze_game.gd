# SINA vetted template: maze (rules, maze generation, input, HUD and headless
# self-test) for the maze genre.
#
# A perfect maze (exactly one route between any two cells) is carved from a
# seeded depth-first walk, so every maze is solvable. Walk from the start to
# the exit within the step limit; gems along the way are optional bonus score.
#
# Controls: keyboard arrows move one cell; touch / mouse - tap on the side of
# the player you want to go (the larger axis of the tap offset decides the
# direction). Enter or a tap restarts after the game ends.
#
# Headless self-test ("-- --sina-autotest"): the autopilot walks the real
# rules along the breadth-first shortest path. SINA_AUTOTEST_PASS is printed
# when the exit is reached within the step limit; SINA_AUTOTEST_FAIL otherwise.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var cols: int = 7
@export var rows: int = 9
@export var gems: int = 5
@export var move_limit: int = 200
@export var maze_seed: int = 1
@export var wall_color: Color = Color(0.5, 0.6, 1.0)
@export var floor_color: Color = Color(0.08, 0.1, 0.2, 0.85)
@export var player_color: Color = Color(1.0, 0.75, 0.2)
@export var gem_color: Color = Color(0.3, 0.9, 0.8)
@export var exit_color: Color = Color(0.4, 1.0, 0.5)
@export var steps_word: String = "Steps"
@export var gems_word: String = "Gems"
@export var win_text: String = "You escaped!"
@export var lose_text: String = "Out of steps"
@export var restart_hint: String = "Press Enter or tap to play again"

const AUTO_EVERY := 3

var steps_used := 0
var gems_found := 0
var finished := false
var won := false
var _open: Array[int] = [] # per cell bitmask of open sides: 1 right, 2 left, 4 down, 8 up
var _gem_cells: Array[int] = []
var _player := 0
var _exit := 0
var _rng := RandomNumberGenerator.new()
var _origin := Vector2.ZERO
var _cell := 64.0
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _route: Array[int] = []

func _ready() -> void:
	add_to_group("game_manager")
	cols = clampi(cols, 4, 15)
	rows = clampi(rows, 4, 21)
	gems = clampi(gems, 0, 20)
	move_limit = maxi(move_limit, cols * rows)
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_rng.seed = maze_seed
	_new_maze()
	if _message != null:
		_message.text = ""
	_layout()
	_update_hud()
	print("SINA_GAME_READY genre=maze cols=%d rows=%d gems=%d limit=%d" % [cols, rows, gems, move_limit])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

# ---------- maze ----------

const DIRS := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
const BITS := [1, 2, 4, 8]
const OPPOSITE := [1, 0, 3, 2]

func _idx(c: Vector2i) -> int:
	return c.y * cols + c.x

func _cell_of(i: int) -> Vector2i:
	return Vector2i(i % cols, i / cols)

func _inside(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < cols and c.y < rows

func _new_maze() -> void:
	var total := cols * rows
	_open.clear()
	for i in range(total):
		_open.append(0)
	var seen: Array[bool] = []
	for i in range(total):
		seen.append(false)
	var stack: Array[int] = [0]
	seen[0] = true
	while not stack.is_empty():
		var cur: int = stack[stack.size() - 1]
		var c := _cell_of(cur)
		var options: Array[int] = []
		for d in range(4):
			var n: Vector2i = c + DIRS[d]
			if _inside(n) and not seen[_idx(n)]:
				options.append(d)
		if options.is_empty():
			stack.pop_back()
			continue
		var d: int = options[_rng.randi_range(0, options.size() - 1)]
		var nxt := _idx(c + DIRS[d])
		_open[cur] |= BITS[d]
		_open[nxt] |= BITS[OPPOSITE[d]]
		seen[nxt] = true
		stack.append(nxt)
	_player = 0
	_exit = total - 1
	# Gems sit on distinct cells that are neither the start nor the exit.
	_gem_cells.clear()
	var guard := 0
	while _gem_cells.size() < mini(gems, total - 2) and guard < 2000:
		guard += 1
		var g := _rng.randi_range(1, total - 2)
		if not _gem_cells.has(g):
			_gem_cells.append(g)

## Breadth-first shortest route (list of cells after `from`, ending at `to`).
func _shortest(from: int, to: int) -> Array[int]:
	var prev: Array[int] = []
	for i in range(cols * rows):
		prev.append(-2)
	prev[from] = -1
	var queue: Array[int] = [from]
	var head := 0
	while head < queue.size():
		var cur: int = queue[head]
		head += 1
		if cur == to:
			break
		var c := _cell_of(cur)
		for d in range(4):
			if (_open[cur] & BITS[d]) != 0:
				var nxt := _idx(c + DIRS[d])
				if prev[nxt] == -2:
					prev[nxt] = cur
					queue.append(nxt)
	var path: Array[int] = []
	var at := to
	while at != from and at >= 0 and prev[at] != -2:
		path.push_front(at)
		at = prev[at]
	return path

func _try_move(d: int) -> bool:
	if finished or (_open[_player] & BITS[d]) == 0:
		return false
	_player = _idx(_cell_of(_player) + DIRS[d])
	steps_used += 1
	get_tree().call_group("sina_media", "play", "click")
	var gi := _gem_cells.find(_player)
	if gi >= 0:
		_gem_cells.remove_at(gi)
		gems_found += 1
		get_tree().call_group("sina_media", "play", "pickup")
	if _player == _exit:
		_finish(true)
	elif steps_used >= move_limit:
		_finish(false)
	return true

func _physics_process(delta: float) -> void:
	_frames += 1
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _autotest:
		if _frames > 3500:
			_autotest_fail("frame budget used up (steps=%d)" % steps_used)
			return
		if _frames % AUTO_EVERY == 0:
			if _route.is_empty():
				_route = _shortest(_player, _exit)
			if _route.is_empty():
				_autotest_fail("no route to the exit")
				return
			var next_cell: int = _route.pop_front()
			var delta_c := _cell_of(next_cell) - _cell_of(_player)
			var d := DIRS.find(delta_c)
			if d < 0 or not _try_move(d):
				_autotest_fail("autopilot could not step to the next cell")
				return
	_update_hud()
	queue_redraw()

func _finish(did_win: bool) -> void:
	finished = true
	won = did_win
	_end_time = 0.0
	if _message != null:
		_message.text = (win_text if did_win else lose_text) + "\n" + restart_hint
	_update_hud()
	if did_win:
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN steps=%d gems=%d" % [steps_used, gems_found])
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=maze cols=%d rows=%d steps_used=%d limit=%d gems_found=%d frames=%d" % [cols, rows, steps_used, move_limit, gems_found, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE steps=%d" % steps_used)
		if _autotest:
			_autotest_fail("out of steps (steps=%d)" % steps_used)

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=maze %s" % reason)
	get_tree().quit(0)

# ---------- input ----------

func _input(event: InputEvent) -> void:
	if finished:
		var tap := (event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed) or (event is InputEventMouseButton and (event as InputEventMouseButton).pressed and event.device != InputEvent.DEVICE_ID_EMULATION)
		if _end_time >= 0.8 and (tap or event.is_action_pressed("ui_accept")):
			get_tree().reload_current_scene()
		return
	if _autotest:
		return
	var pressed_at := Vector2.INF
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.index == 0 and t.pressed:
			pressed_at = t.position
	elif event is InputEventMouseButton and event.device != InputEvent.DEVICE_ID_EMULATION:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT and mb.pressed:
			pressed_at = mb.position
	if pressed_at != Vector2.INF:
		var local := _to_local(pressed_at)
		var centre := _origin + (Vector2(_cell_of(_player)) + Vector2(0.5, 0.5)) * _cell
		var off := local - centre
		if absf(off.x) >= absf(off.y):
			_try_move(0 if off.x > 0.0 else 1)
		else:
			_try_move(2 if off.y > 0.0 else 3)
	if event is InputEventKey and (event as InputEventKey).pressed:
		if event.is_action_pressed("ui_right"):
			_try_move(0)
		elif event.is_action_pressed("ui_left"):
			_try_move(1)
		elif event.is_action_pressed("ui_down"):
			_try_move(2)
		elif event.is_action_pressed("ui_up"):
			_try_move(3)

func _to_local(screen: Vector2) -> Vector2:
	return get_global_transform_with_canvas().affine_inverse() * screen

# ---------- view ----------

func _layout() -> void:
	var view := get_viewport_rect().size
	var top := 190.0
	var bottom := 60.0
	_cell = floorf(minf((view.x - 40.0) / float(cols), (view.y - top - bottom) / float(rows)))
	_cell = clampf(_cell, 24.0, 120.0)
	var board := Vector2(_cell * cols, _cell * rows)
	_origin = Vector2(floorf((view.x - board.x) / 2.0), top + floorf(maxf(0.0, view.y - top - bottom - board.y) / 2.0))

func _process(_delta: float) -> void:
	_layout()

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s / %s" % [steps_word, _n(steps_used), _n(move_limit)]
	if _status != null:
		_status.text = "%s  %s / %s" % [gems_word, _n(gems_found), _n(gems_found + _gem_cells.size())]

func _draw() -> void:
	var board := Vector2(_cell * cols, _cell * rows)
	draw_rect(Rect2(_origin, board), floor_color, true)
	var thick := maxf(2.0, _cell * 0.08)
	for i in range(cols * rows):
		var c := _cell_of(i)
		var p := _origin + Vector2(c) * _cell
		if (_open[i] & 1) == 0:
			draw_line(p + Vector2(_cell, 0), p + Vector2(_cell, _cell), wall_color, thick)
		if (_open[i] & 4) == 0:
			draw_line(p + Vector2(0, _cell), p + Vector2(_cell, _cell), wall_color, thick)
		if c.x == 0:
			draw_line(p, p + Vector2(0, _cell), wall_color, thick)
		if c.y == 0:
			draw_line(p, p + Vector2(_cell, 0), wall_color, thick)
	var ep := _origin + (Vector2(_cell_of(_exit)) + Vector2(0.5, 0.5)) * _cell
	draw_rect(Rect2(ep - Vector2(_cell, _cell) * 0.32, Vector2(_cell, _cell) * 0.64), exit_color, true)
	for g in _gem_cells:
		var gp := _origin + (Vector2(_cell_of(g)) + Vector2(0.5, 0.5)) * _cell
		var r := _cell * 0.2
		draw_colored_polygon(PackedVector2Array([gp + Vector2(0, -r), gp + Vector2(r, 0), gp + Vector2(0, r), gp + Vector2(-r, 0)]), gem_color)
	var pp := _origin + (Vector2(_cell_of(_player)) + Vector2(0.5, 0.5)) * _cell
	draw_circle(pp, _cell * 0.28, player_color.darkened(0.4))
	draw_circle(pp, _cell * 0.22, player_color)

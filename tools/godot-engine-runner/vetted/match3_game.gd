# SINA vetted template: match-3 puzzle (rules, board, input, HUD and headless
# self-test) for the match3 genre.
#
# A seeded board of gems (each kind has its own colour AND shape, so it reads
# without colour vision). Swap two neighbours to line up 3+ of a kind; matches
# clear, gems fall, new gems drop in, cascades multiply the points. Reach the
# target score before the moves run out. The board never stalls: when no swap
# can make a match it is reshuffled.
#
# Controls: touch / mouse — drag a gem onto a neighbour, or tap one gem then a
# neighbour. Keyboard — arrows move the cursor, Space/Enter grabs the gem,
# then an arrow swaps it. Enter or a tap restarts after the game ends.
#
# Headless self-test ("-- --sina-autotest"): the autopilot plays the real
# rules, always choosing the swap that clears the most gems right now.
# SINA_AUTOTEST_PASS is printed when it reaches the target score;
# SINA_AUTOTEST_FAIL when the moves or the frame budget run out first.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var cols: int = 7
@export var rows: int = 8
@export var kinds: int = 6
@export var moves: int = 24
@export var target_score: int = 600
@export var board_seed: int = 1
@export var palette: String = "#ff5a5f,#ffd166,#06d6a0,#4cc9f0,#9b5de5,#f8f9fa"
@export var board_color: Color = Color(0.08, 0.1, 0.2, 0.85)
@export var frame_color: Color = Color(0.5, 0.6, 1.0)
@export var score_word: String = "Score"
@export var moves_word: String = "Moves"
@export var target_word: String = "Target"
@export var win_text: String = "You win!"
@export var lose_text: String = "Out of moves"
@export var restart_hint: String = "Press Enter or tap to play again"

const SWAP_TIME := 0.14
const CLEAR_TIME := 0.2
const FALL_SPEED := 9.0 # cells per second

enum Phase { IDLE, SWAP, SWAP_BACK, CLEAR, FALL, DONE }

var score := 0
var moves_left := 0
var finished := false
var won := false
var _grid: Array[int] = []
var _fall: Array[float] = [] # visual offset (in cells) of each gem above its slot
var _clearing: Array[bool] = []
var _colors: Array[Color] = []
var _rng := RandomNumberGenerator.new()
var _phase := Phase.IDLE
var _timer := 0.0
var _combo := 0
var _swap_a := Vector2i(-1, -1)
var _swap_b := Vector2i(-1, -1)
var _selected := Vector2i(-1, -1)
var _cursor := Vector2i(0, 0)
var _grabbed := false
var _show_cursor := false
var _press_cell := Vector2i(-1, -1)
var _press_pos := Vector2.ZERO
var _origin := Vector2.ZERO
var _cell := 64.0
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _shuffles := 0
var _cleared_total := 0

func _ready() -> void:
	add_to_group("game_manager")
	cols = clampi(cols, 5, 9)
	rows = clampi(rows, 5, 10)
	kinds = clampi(kinds, 4, 6)
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	for part in palette.split(","):
		_colors.append(Color.html(part.strip_edges()))
	while _colors.size() < 6:
		_colors.append(Color(1, 1, 1))
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_rng.seed = board_seed
	moves_left = moves
	_new_board()
	if _message != null:
		_message.text = ""
	_layout()
	_update_hud()
	print("SINA_GAME_READY genre=match3 board=%dx%d kinds=%d moves=%d target=%d" % [cols, rows, kinds, moves, target_score])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

# ---------- board ----------

func _idx(c: Vector2i) -> int:
	return c.y * cols + c.x

func _inside(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < cols and c.y < rows

func _new_board() -> void:
	_grid.resize(cols * rows)
	_fall.resize(cols * rows)
	_clearing.resize(cols * rows)
	var guard := 0
	while true:
		guard += 1
		for y in range(rows):
			for x in range(cols):
				var k := _rng.randi_range(0, kinds - 1)
				var tries := 0
				while tries < 12 and ((x >= 2 and _grid[y * cols + x - 1] == k and _grid[y * cols + x - 2] == k) or (y >= 2 and _grid[(y - 1) * cols + x] == k and _grid[(y - 2) * cols + x] == k)):
					k = _rng.randi_range(0, kinds - 1)
					tries += 1
				_grid[y * cols + x] = k
				_fall[y * cols + x] = float(rows)
				_clearing[y * cols + x] = false
		if _find_matches().is_empty() and _best_move()["gain"] > 0:
			break
		if guard > 50:
			break
	_phase = Phase.FALL

func _find_matches() -> Array[int]:
	var hit := {}
	for y in range(rows):
		var run := 1
		for x in range(1, cols + 1):
			var same := x < cols and _grid[y * cols + x] >= 0 and _grid[y * cols + x] == _grid[y * cols + x - 1]
			if same:
				run += 1
			else:
				if run >= 3 and _grid[y * cols + x - 1] >= 0:
					for k in range(run):
						hit[y * cols + x - 1 - k] = true
				run = 1
	for x in range(cols):
		var run := 1
		for y in range(1, rows + 1):
			var same := y < rows and _grid[y * cols + x] >= 0 and _grid[y * cols + x] == _grid[(y - 1) * cols + x]
			if same:
				run += 1
			else:
				if run >= 3 and _grid[(y - 1) * cols + x] >= 0:
					for k in range(run):
						hit[(y - 1 - k) * cols + x] = true
				run = 1
	var out: Array[int] = []
	for key in hit.keys():
		out.append(int(key))
	return out

func _swap_cells(a: Vector2i, b: Vector2i) -> void:
	var t := _grid[_idx(a)]
	_grid[_idx(a)] = _grid[_idx(b)]
	_grid[_idx(b)] = t

## Best swap on the current board: {"a", "b", "gain"} (gain = gems cleared at once, 0 = no move).
func _best_move() -> Dictionary:
	var best := {"a": Vector2i(-1, -1), "b": Vector2i(-1, -1), "gain": 0}
	for y in range(rows):
		for x in range(cols):
			for off in [Vector2i(1, 0), Vector2i(0, 1)]:
				var a := Vector2i(x, y)
				var b: Vector2i = a + off
				if not _inside(b):
					continue
				_swap_cells(a, b)
				var gain := _find_matches().size()
				_swap_cells(a, b)
				if gain > int(best["gain"]):
					best = {"a": a, "b": b, "gain": gain}
	return best

func _reshuffle() -> void:
	_shuffles += 1
	var guard := 0
	while guard < 60:
		guard += 1
		for i in range(_grid.size() - 1, 0, -1):
			var j := _rng.randi_range(0, i)
			var t := _grid[i]
			_grid[i] = _grid[j]
			_grid[j] = t
		if _find_matches().is_empty() and int(_best_move()["gain"]) > 0:
			break
	if int(_best_move()["gain"]) == 0:
		_new_board()
	print("SINA_MATCH3_SHUFFLE %d" % _shuffles)

# ---------- turn flow ----------

func _try_swap(a: Vector2i, b: Vector2i) -> void:
	if finished or _phase != Phase.IDLE or not _inside(a) or not _inside(b):
		return
	if absi(a.x - b.x) + absi(a.y - b.y) != 1:
		return
	_selected = Vector2i(-1, -1)
	_grabbed = false
	_swap_a = a
	_swap_b = b
	_swap_cells(a, b)
	_phase = Phase.SWAP
	_timer = SWAP_TIME

func _physics_process(delta: float) -> void:
	_frames += 1
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _autotest and _frames > 3500:
		_autotest_fail("frame budget used up (score=%d target=%d moves_left=%d)" % [score, target_score, moves_left])
		return
	match _phase:
		Phase.SWAP:
			_timer -= delta
			if _timer <= 0.0:
				if _find_matches().is_empty():
					_swap_cells(_swap_a, _swap_b)
					_phase = Phase.SWAP_BACK
					_timer = SWAP_TIME
				else:
					moves_left -= 1
					_combo = 0
					_start_clear()
		Phase.SWAP_BACK:
			_timer -= delta
			if _timer <= 0.0:
				_phase = Phase.IDLE
		Phase.CLEAR:
			_timer -= delta
			if _timer <= 0.0:
				_collapse()
				_phase = Phase.FALL
		Phase.FALL:
			var moving := false
			for i in range(_fall.size()):
				if _fall[i] > 0.0:
					_fall[i] = maxf(0.0, _fall[i] - FALL_SPEED * delta)
					moving = true
			if not moving:
				if not _find_matches().is_empty():
					_start_clear()
				else:
					_settle()
		Phase.IDLE:
			if _autotest:
				var best := _best_move()
				_try_swap(best["a"], best["b"])
	_update_hud()
	queue_redraw()

func _start_clear() -> void:
	_combo += 1
	var hit := _find_matches()
	for i in hit:
		_clearing[i] = true
	score += hit.size() * 10 * _combo
	get_tree().call_group("sina_media", "play", "explosion" if _combo > 1 else "pickup")
	_cleared_total += hit.size()
	_phase = Phase.CLEAR
	_timer = CLEAR_TIME

func _collapse() -> void:
	for x in range(cols):
		var write := rows - 1
		for y in range(rows - 1, -1, -1):
			var i := y * cols + x
			if _clearing[i]:
				continue
			var dst := write * cols + x
			_grid[dst] = _grid[i]
			_fall[dst] = float(write - y) + _fall[i]
			_clearing[dst] = false
			write -= 1
		for y in range(write, -1, -1):
			var i := y * cols + x
			_grid[i] = _rng.randi_range(0, kinds - 1)
			_fall[i] = float(write + 1)
			_clearing[i] = false

func _settle() -> void:
	_phase = Phase.IDLE
	if score >= target_score:
		_finish(true)
		return
	if moves_left <= 0:
		_finish(false)
		return
	if int(_best_move()["gain"]) == 0:
		_reshuffle()

func _finish(did_win: bool) -> void:
	finished = true
	won = did_win
	_phase = Phase.DONE
	_end_time = 0.0
	if _message != null:
		_message.text = (win_text if did_win else lose_text) + "\n" + restart_hint
	_update_hud()
	if did_win:
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN score=%d moves_left=%d" % [score, moves_left])
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=match3 score=%d target=%d moves_used=%d cleared=%d shuffles=%d frames=%d" % [score, target_score, moves - moves_left, _cleared_total, _shuffles, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE score=%d" % score)
		if _autotest:
			_autotest_fail("out of moves (score=%d target=%d)" % [score, target_score])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=match3 %s" % reason)
	get_tree().quit(0)

# ---------- input ----------

func _cell_at(p: Vector2) -> Vector2i:
	var q := (p - _origin) / _cell
	var c := Vector2i(int(floor(q.x)), int(floor(q.y)))
	return c if _inside(c) else Vector2i(-1, -1)

func _input(event: InputEvent) -> void:
	if finished:
		var tap := (event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed) or (event is InputEventMouseButton and (event as InputEventMouseButton).pressed and event.device != InputEvent.DEVICE_ID_EMULATION)
		if _end_time >= 0.8 and (tap or event.is_action_pressed("ui_accept")):
			get_tree().reload_current_scene()
		return
	if _autotest:
		return
	var pressed_at := Vector2.INF
	var released_at := Vector2.INF
	var dragged_to := Vector2.INF
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.index == 0:
			if t.pressed:
				pressed_at = t.position
			else:
				released_at = t.position
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == 0:
			dragged_to = d.position
	elif event is InputEventMouseButton and event.device != InputEvent.DEVICE_ID_EMULATION:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				pressed_at = mb.position
			else:
				released_at = mb.position
	elif event is InputEventMouseMotion and event.device != InputEvent.DEVICE_ID_EMULATION and (event as InputEventMouseMotion).button_mask & MOUSE_BUTTON_MASK_LEFT:
		dragged_to = (event as InputEventMouseMotion).position
	if pressed_at != Vector2.INF:
		_show_cursor = false
		_press_cell = _cell_at(_to_local(pressed_at))
		_press_pos = _to_local(pressed_at)
		if _press_cell.x >= 0 and _selected.x >= 0 and _press_cell != _selected:
			if absi(_press_cell.x - _selected.x) + absi(_press_cell.y - _selected.y) == 1:
				_try_swap(_selected, _press_cell)
				_press_cell = Vector2i(-1, -1)
				return
		if _press_cell.x >= 0:
			_selected = _press_cell
	if dragged_to != Vector2.INF and _press_cell.x >= 0:
		var delta := _to_local(dragged_to) - _press_pos
		if delta.length() > _cell * 0.45:
			var dir := Vector2i(signi(int(delta.x)), 0) if absf(delta.x) > absf(delta.y) else Vector2i(0, signi(int(delta.y)))
			var from := _press_cell
			_press_cell = Vector2i(-1, -1)
			_try_swap(from, from + dir)
	if released_at != Vector2.INF:
		_press_cell = Vector2i(-1, -1)
	if event is InputEventKey and (event as InputEventKey).pressed:
		_show_cursor = true
		var dir := Vector2i.ZERO
		if event.is_action_pressed("ui_left"):
			dir = Vector2i(-1, 0)
		elif event.is_action_pressed("ui_right"):
			dir = Vector2i(1, 0)
		elif event.is_action_pressed("ui_up"):
			dir = Vector2i(0, -1)
		elif event.is_action_pressed("ui_down"):
			dir = Vector2i(0, 1)
		elif event.is_action_pressed("ui_accept") or (event as InputEventKey).keycode == KEY_SPACE:
			_grabbed = not _grabbed
			_selected = _cursor if _grabbed else Vector2i(-1, -1)
		if dir != Vector2i.ZERO:
			var next := _cursor + dir
			if _inside(next):
				if _grabbed:
					_try_swap(_cursor, next)
				_cursor = next

func _to_local(screen: Vector2) -> Vector2:
	return get_global_transform_with_canvas().affine_inverse() * screen

# ---------- view ----------

func _layout() -> void:
	var view := get_viewport_rect().size
	var top := 190.0
	var bottom := 60.0
	_cell = floorf(minf((view.x - 56.0) / float(cols), (view.y - top - bottom) / float(rows)))
	_cell = clampf(_cell, 32.0, 120.0)
	var board := Vector2(_cell * cols, _cell * rows)
	_origin = Vector2(floorf((view.x - board.x) / 2.0), top + floorf(maxf(0.0, view.y - top - bottom - board.y) / 2.0))

func _process(_delta: float) -> void:
	_layout()

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s / %s" % [score_word, _n(score), _n(target_score)]
	if _status != null:
		_status.text = "%s  %s" % [moves_word, _n(moves_left)]

func _gem_points(kind: int, c: Vector2, r: float) -> PackedVector2Array:
	var pts := PackedVector2Array()
	match kind:
		0:
			for i in range(20):
				var a := TAU * i / 20.0
				pts.append(c + Vector2(cos(a), sin(a)) * r)
		1:
			pts = PackedVector2Array([c + Vector2(0, -r), c + Vector2(r * 0.8, 0), c + Vector2(0, r), c + Vector2(-r * 0.8, 0)])
		2:
			var s := r * 0.8
			pts = PackedVector2Array([c + Vector2(-s, -s), c + Vector2(s, -s), c + Vector2(s, s), c + Vector2(-s, s)])
		3:
			pts = PackedVector2Array([c + Vector2(0, -r), c + Vector2(r * 0.9, r * 0.75), c + Vector2(-r * 0.9, r * 0.75)])
		4:
			for i in range(6):
				var a := TAU * i / 6.0 + PI / 6.0
				pts.append(c + Vector2(cos(a), sin(a)) * r)
		_:
			for i in range(10):
				var a := TAU * i / 10.0 - PI / 2.0
				var rr := r if i % 2 == 0 else r * 0.45
				pts.append(c + Vector2(cos(a), sin(a)) * rr)
	return pts

func _draw() -> void:
	var board := Rect2(_origin - Vector2(8, 8), Vector2(_cell * cols, _cell * rows) + Vector2(16, 16))
	draw_rect(board, board_color)
	draw_rect(board, frame_color, false, 3.0)
	for y in range(rows):
		for x in range(cols):
			if (x + y) % 2 == 0:
				draw_rect(Rect2(_origin + Vector2(x, y) * _cell, Vector2(_cell, _cell)), Color(1, 1, 1, 0.04))
	var swap_t := 0.0
	if _phase == Phase.SWAP or _phase == Phase.SWAP_BACK:
		swap_t = clampf(_timer / SWAP_TIME, 0.0, 1.0)
	for y in range(rows):
		for x in range(cols):
			var i := y * cols + x
			var k := _grid[i]
			if k < 0:
				continue
			var pos := Vector2(x + 0.5, y + 0.5 - _fall[i])
			if swap_t > 0.0:
				var here := Vector2i(x, y)
				if here == _swap_a:
					pos = pos.lerp(Vector2(_swap_b) + Vector2(0.5, 0.5), swap_t)
				elif here == _swap_b:
					pos = pos.lerp(Vector2(_swap_a) + Vector2(0.5, 0.5), swap_t)
			if pos.y < -0.5:
				continue
			var c := _origin + pos * _cell
			var r := _cell * 0.38
			var col := _colors[k % _colors.size()]
			if _clearing[i] and _phase == Phase.CLEAR:
				var t := clampf(_timer / CLEAR_TIME, 0.0, 1.0)
				r *= 0.4 + 0.8 * t
				col = col.lerp(Color(1, 1, 1), 1.0 - t)
			draw_colored_polygon(_gem_points(k, c + Vector2(0, r * 0.12), r), Color(0, 0, 0, 0.35))
			draw_colored_polygon(_gem_points(k, c, r), col)
			draw_colored_polygon(_gem_points(k, c - Vector2(r * 0.18, r * 0.2), r * 0.38), col.lightened(0.45))
	if _selected.x >= 0:
		draw_rect(Rect2(_origin + Vector2(_selected) * _cell + Vector2(3, 3), Vector2(_cell - 6, _cell - 6)), Color(1, 1, 1, 0.95), false, 4.0)
	if _show_cursor:
		draw_rect(Rect2(_origin + Vector2(_cursor) * _cell + Vector2(1, 1), Vector2(_cell - 2, _cell - 2)), frame_color.lightened(0.4), false, 2.0)

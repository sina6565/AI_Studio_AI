# SINA vetted template: sliding-tile puzzle (rules, board, input, HUD and
# headless self-test) for the slide_puzzle genre.
#
# A square board of numbered tiles with one gap. Slide the tiles next to the
# gap until the numbers run in order. The board is scrambled from the solved
# state by legal moves only (seeded, never undoing the previous move), so every
# board is solvable. Colours form a gradient along the solution so progress
# reads without the numbers.
#
# Controls: touch / mouse - tap a tile in the gap's row or column and it (and
# the tiles between it and the gap) slide. Keyboard - an arrow slides the tile
# that sits on the opposite side of the gap in that direction. Enter or a tap
# restarts after the game ends.
#
# Headless self-test ("-- --sina-autotest"): the autopilot plays the real
# rules by undoing the scramble move by move. SINA_AUTOTEST_PASS is printed
# when the board is solved within the move limit; SINA_AUTOTEST_FAIL otherwise.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var size: int = 3
@export var scramble: int = 40
@export var move_limit: int = 120
@export var board_seed: int = 1
@export var tile_color: Color = Color(0.3, 0.6, 1.0)
@export var tile_color_end: Color = Color(1.0, 0.75, 0.2)
@export var board_color: Color = Color(0.08, 0.1, 0.2, 0.85)
@export var frame_color: Color = Color(0.5, 0.6, 1.0)
@export var moves_word: String = "Moves"
@export var tiles_word: String = "In place"
@export var win_text: String = "Solved!"
@export var lose_text: String = "Out of moves"
@export var restart_hint: String = "Press Enter or tap to play again"

const SLIDE_SPEED := 9.0
const AUTO_EVERY := 4

var moves_used := 0
var finished := false
var won := false
var _tiles: Array[int] = []
var _offset: Array[Vector2] = [] # visual offset (in cells) of each slot's tile
var _history: Array[int] = [] # slot index each scramble move moved the gap into (undo = move that slot's tile back)
var _rng := RandomNumberGenerator.new()
var _origin := Vector2.ZERO
var _cell := 96.0
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _font: Font
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _scramble_done := 0

func _ready() -> void:
	add_to_group("game_manager")
	size = clampi(size, 3, 5)
	scramble = clampi(scramble, 8, 200)
	move_limit = maxi(move_limit, scramble + 10)
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	if _hud != null:
		_font = _hud.get("font") as Font
	if _font == null:
		_font = ThemeDB.fallback_font
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_rng.seed = board_seed
	_new_board()
	if _message != null:
		_message.text = ""
	_layout()
	_update_hud()
	print("SINA_GAME_READY genre=slide_puzzle size=%d scramble=%d limit=%d" % [size, scramble, move_limit])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

# ---------- board ----------

func _idx(c: Vector2i) -> int:
	return c.y * size + c.x

func _cell_of(i: int) -> Vector2i:
	return Vector2i(i % size, i / size)

func _inside(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < size and c.y < size

func _gap() -> int:
	return _tiles.find(0)

func _is_solved() -> bool:
	for i in range(_tiles.size() - 1):
		if _tiles[i] != i + 1:
			return false
	return _tiles[_tiles.size() - 1] == 0

func _count_in_place() -> int:
	var n := 0
	for i in range(_tiles.size() - 1):
		if _tiles[i] == i + 1:
			n += 1
	return n

func _new_board() -> void:
	var total := size * size
	_tiles.clear()
	_offset.clear()
	for i in range(total - 1):
		_tiles.append(i + 1)
	_tiles.append(0)
	for i in range(total):
		_offset.append(Vector2.ZERO)
	_history.clear()
	var gap := total - 1
	var previous := -1
	var steps := 0
	# Scramble by legal moves only, never undoing the move just made; keep going
	# past the requested depth if the walk happened to end on the solved board.
	while steps < scramble or _is_solved():
		var g := _cell_of(gap)
		var options: Array[int] = []
		for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var n: Vector2i = g + d
			if _inside(n) and _idx(n) != previous:
				options.append(_idx(n))
		var pick: int = options[_rng.randi_range(0, options.size() - 1)]
		_tiles[gap] = _tiles[pick]
		_tiles[pick] = 0
		_history.append(gap) # the tile now at `gap` came from `pick`; undo moves it back from `gap` into `pick`
		previous = gap
		gap = pick
		steps += 1
	_scramble_done = steps

## Slide the tile at `slot` into the gap (it must be a neighbour). Returns true when it moved.
func _slide(slot: int) -> bool:
	var gap := _gap()
	var a := _cell_of(slot)
	var b := _cell_of(gap)
	if absi(a.x - b.x) + absi(a.y - b.y) != 1:
		return false
	_tiles[gap] = _tiles[slot]
	_tiles[slot] = 0
	_offset[gap] = Vector2(a - b)
	moves_used += 1
	get_tree().call_group("sina_media", "play", "click")
	return true

## Tap on any tile in the gap's row or column: slide the whole run towards the gap.
func _slide_line(slot: int) -> void:
	if finished:
		return
	var gap := _gap()
	var a := _cell_of(slot)
	var b := _cell_of(gap)
	if slot == gap or (a.x != b.x and a.y != b.y):
		return
	var step := Vector2i(signi(b.x - a.x), signi(b.y - a.y))
	var run: Array[int] = []
	var c := b - step
	while true:
		run.append(_idx(c))
		if c == a:
			break
		c -= step
	for s in run:
		if moves_used >= move_limit:
			break
		_slide(s)
	_after_move()

func _after_move() -> void:
	if _is_solved():
		_finish(true)
	elif moves_used >= move_limit:
		_finish(false)

func _physics_process(delta: float) -> void:
	_frames += 1
	for i in range(_offset.size()):
		if _offset[i] != Vector2.ZERO:
			_offset[i] = _offset[i].move_toward(Vector2.ZERO, SLIDE_SPEED * delta)
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _autotest:
		if _frames > 3500:
			_autotest_fail("frame budget used up (moves=%d in_place=%d)" % [moves_used, _count_in_place()])
			return
		if _frames % AUTO_EVERY == 0:
			if _history.is_empty():
				_autotest_fail("scramble undone but board is not solved")
				return
			var back: int = _history.pop_back()
			# `back` is the slot the gap moved into; the tile there goes back to where the gap came from.
			var gap := _gap()
			if gap == back:
				_autotest_fail("autopilot lost the gap")
				return
			_slide(back)
			_after_move()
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
		print("SINA_GAME_WIN moves=%d" % moves_used)
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=slide_puzzle size=%d scramble=%d moves_used=%d limit=%d frames=%d" % [size, _scramble_done, moves_used, move_limit, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE moves=%d" % moves_used)
		if _autotest:
			_autotest_fail("out of moves (moves=%d in_place=%d)" % [moves_used, _count_in_place()])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=slide_puzzle %s" % reason)
	get_tree().quit(0)

# ---------- input ----------

func _slot_at(p: Vector2) -> int:
	var q := (p - _origin) / _cell
	var c := Vector2i(int(floor(q.x)), int(floor(q.y)))
	return _idx(c) if _inside(c) else -1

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
		var slot := _slot_at(_to_local(pressed_at))
		if slot >= 0:
			_slide_line(slot)
	if event is InputEventKey and (event as InputEventKey).pressed:
		var dir := Vector2i.ZERO
		if event.is_action_pressed("ui_left"):
			dir = Vector2i(-1, 0)
		elif event.is_action_pressed("ui_right"):
			dir = Vector2i(1, 0)
		elif event.is_action_pressed("ui_up"):
			dir = Vector2i(0, -1)
		elif event.is_action_pressed("ui_down"):
			dir = Vector2i(0, 1)
		if dir != Vector2i.ZERO:
			# The tile on the far side of the gap moves in the pressed direction.
			var from := _cell_of(_gap()) - dir
			if _inside(from):
				_slide(_idx(from))
				_after_move()

func _to_local(screen: Vector2) -> Vector2:
	return get_global_transform_with_canvas().affine_inverse() * screen

# ---------- view ----------

func _layout() -> void:
	var view := get_viewport_rect().size
	var top := 190.0
	var bottom := 60.0
	_cell = floorf(minf((view.x - 56.0) / float(size), (view.y - top - bottom) / float(size)))
	_cell = clampf(_cell, 48.0, 190.0)
	var board := Vector2(_cell * size, _cell * size)
	_origin = Vector2(floorf((view.x - board.x) / 2.0), top + floorf(maxf(0.0, view.y - top - bottom - board.y) / 2.0))

func _process(_delta: float) -> void:
	_layout()

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s / %s" % [moves_word, _n(moves_used), _n(move_limit)]
	if _status != null:
		_status.text = "%s  %s / %s" % [tiles_word, _n(_count_in_place()), _n(size * size - 1)]

func _draw() -> void:
	var pad := _cell * 0.06
	var board := Vector2(_cell * size, _cell * size)
	draw_rect(Rect2(_origin - Vector2(pad, pad), board + Vector2(pad, pad) * 2.0), board_color, true)
	draw_rect(Rect2(_origin - Vector2(pad, pad), board + Vector2(pad, pad) * 2.0), frame_color, false, 3.0)
	var total := size * size - 1
	for i in range(_tiles.size()):
		var v := _tiles[i]
		if v == 0:
			continue
		var c := _cell_of(i)
		var pos := _origin + (Vector2(c) + _offset[i]) * _cell
		var rect := Rect2(pos + Vector2(pad, pad), Vector2(_cell, _cell) - Vector2(pad, pad) * 2.0)
		var shade := tile_color.lerp(tile_color_end, float(v - 1) / float(maxi(1, total - 1)))
		if v == i + 1:
			shade = shade.lightened(0.18)
		draw_rect(rect, shade.darkened(0.35), true)
		draw_rect(rect.grow(-_cell * 0.04), shade, true)
		var label := _n(v)
		var fs := int(_cell * 0.42)
		var text_size := _font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, fs)
		var base := rect.get_center() + Vector2(-text_size.x / 2.0, text_size.y * 0.3)
		draw_string(_font, base + Vector2(2, 2), label, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(0, 0, 0, 0.45))
		draw_string(_font, base, label, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(1, 1, 1))

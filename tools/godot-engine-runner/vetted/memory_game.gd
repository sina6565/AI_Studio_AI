# SINA vetted template: memory card pairs (rules, board, input, HUD and
# headless self-test) for the memory_pairs genre.
#
# A grid of face-down cards hides matching pairs. Flip two cards per turn:
# a match stays face up, a mismatch flips back after a short pause. Clear
# every pair within the turn limit. The deal is shuffled from a seed, so a
# board is always reproducible and always has exactly two cards per symbol.
#
# Controls: touch / mouse - tap a card. Keyboard - arrows move the cursor,
# Enter flips the card under it. Enter or a tap restarts after the game ends.
#
# Headless self-test ("-- --sina-autotest"): the autopilot plays the real
# rules with a perfect memory of every card it has seen (flip an unseen card,
# or finish a known pair). SINA_AUTOTEST_PASS is printed when every pair is
# found within the turn limit; SINA_AUTOTEST_FAIL otherwise.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var cols: int = 4
@export var rows: int = 4
@export var turn_limit: int = 28
@export var board_seed: int = 1
@export var tile_color: Color = Color(0.3, 0.6, 1.0)
@export var tile_color_end: Color = Color(1.0, 0.75, 0.2)
@export var board_color: Color = Color(0.08, 0.1, 0.2, 0.85)
@export var frame_color: Color = Color(0.5, 0.6, 1.0)
@export var turns_word: String = "Turns"
@export var pairs_word: String = "Pairs"
@export var win_text: String = "All pairs found!"
@export var lose_text: String = "Out of turns"
@export var restart_hint: String = "Press Enter or tap to play again"

const MISMATCH_PAUSE := 0.5
const AUTO_EVERY := 4

var turns_used := 0
var pairs_found := 0
var finished := false
var won := false
var _cards: Array[int] = [] # symbol id per slot
var _up: Array[bool] = [] # face up (flipped or matched)
var _done: Array[bool] = [] # matched
var _first := -1
var _second := -1
var _pause := 0.0
var _cursor := 0
var _seen: Dictionary = {} # slot -> true for every card the autopilot has seen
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

func _ready() -> void:
	add_to_group("game_manager")
	cols = clampi(cols, 2, 5)
	rows = clampi(rows, 2, 7)
	if (cols * rows) % 2 == 1:
		rows += 1
	turn_limit = maxi(turn_limit, cols * rows / 2 + 2)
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
	_deal()
	if _message != null:
		_message.text = ""
	_layout()
	_update_hud()
	print("SINA_GAME_READY genre=memory_pairs cols=%d rows=%d limit=%d" % [cols, rows, turn_limit])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

func _total_pairs() -> int:
	return cols * rows / 2

func _deal() -> void:
	var total := cols * rows
	_cards.clear()
	_up.clear()
	_done.clear()
	for i in range(total / 2):
		_cards.append(i)
		_cards.append(i)
	# Fisher-Yates with the seeded generator.
	for i in range(total - 1, 0, -1):
		var j := _rng.randi_range(0, i)
		var t := _cards[i]
		_cards[i] = _cards[j]
		_cards[j] = t
	for i in range(total):
		_up.append(false)
		_done.append(false)

## Flip the card in `slot`. Returns true when it was turned over.
func _flip(slot: int) -> bool:
	if finished or _pause > 0.0 or slot < 0 or slot >= _cards.size() or _up[slot]:
		return false
	_up[slot] = true
	_seen[slot] = true
	get_tree().call_group("sina_media", "play", "click")
	if _first < 0:
		_first = slot
		return true
	_second = slot
	turns_used += 1
	if _cards[_first] == _cards[_second]:
		_done[_first] = true
		_done[_second] = true
		pairs_found += 1
		_first = -1
		_second = -1
		get_tree().call_group("sina_media", "play", "coin")
		_after_turn()
	else:
		_pause = MISMATCH_PAUSE
	return true

func _after_turn() -> void:
	if pairs_found >= _total_pairs():
		_finish(true)
	elif turns_used >= turn_limit and _pause <= 0.0:
		_finish(false)

func _autopilot() -> void:
	if _pause > 0.0:
		return
	if _first >= 0:
		# Second card of the turn: finish the pair if the first card's twin was seen, else try an unseen card.
		var twin := -1
		for s in _seen.keys():
			if s != _first and not _done[s] and _cards[s] == _cards[_first]:
				twin = s
		if twin >= 0:
			_flip(twin)
			return
		for s in range(_cards.size()):
			if not _up[s] and not _seen.has(s):
				_flip(s)
				return
		_flip(_any_down())
		return
	# First card of the turn: a known pair first, else an unseen card.
	var by_symbol: Dictionary = {}
	for s in _seen.keys():
		if _done[s]:
			continue
		var k: int = _cards[s]
		if by_symbol.has(k):
			_flip(by_symbol[k])
			return
		by_symbol[k] = s
	for s in range(_cards.size()):
		if not _up[s] and not _seen.has(s):
			_flip(s)
			return
	_flip(_any_down())

func _any_down() -> int:
	for s in range(_cards.size()):
		if not _up[s]:
			return s
	return -1

func _physics_process(delta: float) -> void:
	_frames += 1
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _pause > 0.0:
		_pause -= delta
		if _pause <= 0.0:
			_pause = 0.0
			if _first >= 0 and _second >= 0:
				_up[_first] = false
				_up[_second] = false
				_first = -1
				_second = -1
			_after_turn()
	if _autotest and not finished:
		if _frames > 3500:
			_autotest_fail("frame budget used up (turns=%d pairs=%d)" % [turns_used, pairs_found])
			return
		if _frames % AUTO_EVERY == 0:
			_autopilot()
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
		print("SINA_GAME_WIN turns=%d" % turns_used)
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=memory_pairs pairs=%d turns_used=%d limit=%d frames=%d" % [pairs_found, turns_used, turn_limit, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE turns=%d" % turns_used)
		if _autotest:
			_autotest_fail("out of turns (turns=%d pairs=%d)" % [turns_used, pairs_found])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=memory_pairs %s" % reason)
	get_tree().quit(0)

# ---------- input ----------

func _slot_at(p: Vector2) -> int:
	var q := (p - _origin) / _cell
	var cx := int(floor(q.x))
	var cy := int(floor(q.y))
	if cx < 0 or cy < 0 or cx >= cols or cy >= rows:
		return -1
	return cy * cols + cx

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
			_cursor = slot
			_flip(slot)
	if event is InputEventKey and (event as InputEventKey).pressed:
		var c := Vector2i(_cursor % cols, _cursor / cols)
		if event.is_action_pressed("ui_left"):
			c.x = (c.x + cols - 1) % cols
		elif event.is_action_pressed("ui_right"):
			c.x = (c.x + 1) % cols
		elif event.is_action_pressed("ui_up"):
			c.y = (c.y + rows - 1) % rows
		elif event.is_action_pressed("ui_down"):
			c.y = (c.y + 1) % rows
		elif event.is_action_pressed("ui_accept"):
			_flip(_cursor)
		_cursor = c.y * cols + c.x

func _to_local(screen: Vector2) -> Vector2:
	return get_global_transform_with_canvas().affine_inverse() * screen

# ---------- view ----------

func _layout() -> void:
	var view := get_viewport_rect().size
	var top := 190.0
	var bottom := 60.0
	_cell = floorf(minf((view.x - 56.0) / float(cols), (view.y - top - bottom) / float(rows)))
	_cell = clampf(_cell, 48.0, 190.0)
	var board := Vector2(_cell * cols, _cell * rows)
	_origin = Vector2(floorf((view.x - board.x) / 2.0), top + floorf(maxf(0.0, view.y - top - bottom - board.y) / 2.0))

func _process(_delta: float) -> void:
	_layout()

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s / %s" % [turns_word, _n(turns_used), _n(turn_limit)]
	if _status != null:
		_status.text = "%s  %s / %s" % [pairs_word, _n(pairs_found), _n(_total_pairs())]

func _symbol(centre: Vector2, r: float, id: int, col: Color) -> void:
	match id % 6:
		0:
			draw_circle(centre, r, col)
		1:
			draw_rect(Rect2(centre - Vector2(r, r), Vector2(r, r) * 2.0), col, true)
		2:
			draw_colored_polygon(PackedVector2Array([centre + Vector2(0, -r), centre + Vector2(r, r * 0.8), centre + Vector2(-r, r * 0.8)]), col)
		3:
			draw_colored_polygon(PackedVector2Array([centre + Vector2(0, -r), centre + Vector2(r, 0), centre + Vector2(0, r), centre + Vector2(-r, 0)]), col)
		4:
			draw_circle(centre, r, col)
			draw_circle(centre, r * 0.45, col.darkened(0.55))
		_:
			draw_rect(Rect2(centre - Vector2(r, r * 0.35), Vector2(r, r * 0.35) * 2.0), col, true)
			draw_rect(Rect2(centre - Vector2(r * 0.35, r), Vector2(r * 0.35, r) * 2.0), col, true)

func _draw() -> void:
	var pad := _cell * 0.07
	var board := Vector2(_cell * cols, _cell * rows)
	draw_rect(Rect2(_origin - Vector2(pad, pad), board + Vector2(pad, pad) * 2.0), board_color, true)
	draw_rect(Rect2(_origin - Vector2(pad, pad), board + Vector2(pad, pad) * 2.0), frame_color, false, 3.0)
	var pairs := _total_pairs()
	for i in range(_cards.size()):
		var c := Vector2i(i % cols, i / cols)
		var rect := Rect2(_origin + Vector2(c) * _cell + Vector2(pad, pad), Vector2(_cell, _cell) - Vector2(pad, pad) * 2.0)
		if _up[i]:
			var shade := tile_color.lerp(tile_color_end, float(_cards[i]) / float(maxi(1, pairs - 1)))
			if _done[i]:
				shade = shade.darkened(0.25)
			draw_rect(rect, shade.darkened(0.35), true)
			draw_rect(rect.grow(-_cell * 0.04), shade.lightened(0.1), true)
			_symbol(rect.get_center(), _cell * 0.24, _cards[i], Color(1, 1, 1, 0.95))
		else:
			draw_rect(rect, frame_color.darkened(0.5), true)
			draw_rect(rect.grow(-_cell * 0.05), tile_color.darkened(0.55), true)
			draw_circle(rect.get_center(), _cell * 0.1, frame_color)
		if i == _cursor and not _autotest:
			draw_rect(rect, Color(1, 1, 1, 0.8), false, 2.0)

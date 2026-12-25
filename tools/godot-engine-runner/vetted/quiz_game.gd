# SINA vetted template: quiz / trivia rules, UI, HUD and headless self-test for
# the quiz genre (English or Persian, right-to-left aware).
#
# Questions arrive as plain data from SINA's planner (each one "question|a|b|
# c|d|correct index", joined with "~", already validated as safe text). The
# script builds its own UI (question card, four answer buttons, timer bar) and
# uses the HUD's bundled Vazirmatn font and RTL setting, so Persian text is
# shaped correctly. A right answer scores 100 plus a time bonus; a wrong
# answer or a timeout costs a life. Answer every question to win.
#
# Controls: tap / click an answer, or press 1-4, or move with ↑ ↓ and confirm
# with Enter / Space. Enter or a tap restarts after the game ends.
#
# Learning-game modes (genre edu_learn, 2026-12-25) reuse this template with
# optional settings; the defaults keep the plain quiz exactly as before:
#   mode_title    shown above each card ("Quiz battle", "Flashcard race", ...)
#   rival_name    + rival_skill (0..1): a seeded rival answers each card too;
#                 finish every card with a score at least the rival's to win
#   streak_bonus  flashcard race: +25 per card in a row answered right
#   genre_tag     genre name used in the SINA_* markers
#
# Headless self-test ("-- --sina-autotest"): checks every question has four
# different, non-empty answers with exactly one correct index, then answers
# each one through the same code path a tap uses. SINA_AUTOTEST_PASS is
# printed when the quiz is completed with every answer accepted.
extends Control

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var questions_a: String = ""
@export var questions_b: String = ""
@export var seconds_per_question: float = 15.0
@export var lives: int = 3
@export var card_color: Color = Color(0.1, 0.12, 0.25, 0.92)
@export var button_color: Color = Color(0.2, 0.3, 0.6)
@export var accent_color: Color = Color(1, 0.8, 0.3)
@export var score_word: String = "Score"
@export var lives_word: String = "Lives"
@export var question_word: String = "Question"
@export var correct_text: String = "Correct!"
@export var wrong_text: String = "Wrong"
@export var timeout_text: String = "Time's up"
@export var win_text: String = "You win!"
@export var lose_text: String = "Game over"
@export var restart_hint: String = "Press Enter or tap to play again"
@export var genre_tag: String = "quiz"
@export var mode_title: String = ""
@export var rival_name: String = ""
@export var rival_skill: float = 0.0
@export var rival_seed: int = 1
@export var rival_word: String = "Rival"
@export var rival_win_text: String = "Your rival wins!"
@export var streak_bonus: bool = false

const FEEDBACK_TIME := 1.1

var score := 0
var finished := false
var won := false
var _questions: Array[Dictionary] = []
var _index := 0
var _time_left := 0.0
var _feedback := 0.0
var _picked := -1
var _focus := 0
var _correct_count := 0
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _font: Font = null
var _rtl := false
var _card: Panel
var _question: Label
var _counter: Label
var _verdict: Label
var _buttons: Array[Button] = []
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _auto_delay := 0.0
var rival_score := 0
var _streak := 0
var _rival_state := 1

func _ready() -> void:
	add_to_group("game_manager")
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	if _hud != null:
		_font = _hud.get("font") as Font
		_rtl = bool(_hud.get("rtl"))
	_rival_state = maxi(1, rival_seed)
	_parse(questions_a)
	_parse(questions_b)
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_build_ui()
	if _message != null:
		_message.text = ""
	if _autotest and not _check_data():
		return
	_show_question()
	print("SINA_GAME_READY genre=%s questions=%d rtl=%s font=%s rival=%s" % [genre_tag, _questions.size(), _rtl, _font != null, rival_name != ""])

func _parse(text: String) -> void:
	for chunk in text.split("~", false):
		var parts := chunk.split("|")
		if parts.size() != 6:
			continue
		_questions.append({"q": parts[0], "answers": [parts[1], parts[2], parts[3], parts[4]], "correct": clampi(int(parts[5]), 0, 3)})

func _check_data() -> bool:
	if _questions.size() < 3:
		_autotest_fail("only %d questions" % _questions.size())
		return false
	for i in range(_questions.size()):
		var q: Dictionary = _questions[i]
		var answers: Array = q["answers"]
		var seen := {}
		for a in answers:
			var s := str(a).strip_edges()
			if s.is_empty() or seen.has(s):
				_autotest_fail("question %d has an empty or repeated answer" % (i + 1))
				return false
			seen[s] = true
		if str(q["q"]).strip_edges().is_empty():
			_autotest_fail("question %d is empty" % (i + 1))
			return false
	return true

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

# ---------- UI ----------

func _style(color: Color, radius: int) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = color
	box.corner_radius_top_left = radius
	box.corner_radius_top_right = radius
	box.corner_radius_bottom_left = radius
	box.corner_radius_bottom_right = radius
	box.content_margin_left = 18
	box.content_margin_right = 18
	box.content_margin_top = 10
	box.content_margin_bottom = 10
	return box

func _label(size_px: int) -> Label:
	var label := Label.new()
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", size_px)
	if _font != null:
		label.add_theme_font_override("font", _font)
	if _rtl:
		label.text_direction = Control.TEXT_DIRECTION_RTL
	return label

func _build_ui() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_card = Panel.new()
	_card.add_theme_stylebox_override("panel", _style(card_color, 22))
	_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_card)
	_counter = _label(24)
	_counter.add_theme_color_override("font_color", accent_color)
	add_child(_counter)
	_question = _label(36)
	add_child(_question)
	_verdict = _label(34)
	add_child(_verdict)
	for i in range(4):
		var b := Button.new()
		b.add_theme_font_size_override("font_size", 30)
		if _font != null:
			b.add_theme_font_override("font", _font)
		if _rtl:
			b.text_direction = Control.TEXT_DIRECTION_RTL
		b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		b.focus_mode = Control.FOCUS_NONE
		for state in ["normal", "hover", "pressed", "disabled", "focus"]:
			b.add_theme_stylebox_override(state, _style(button_color if state != "hover" else button_color.lightened(0.15), 18))
		b.add_theme_color_override("font_color", Color(1, 1, 1))
		b.add_theme_color_override("font_disabled_color", Color(1, 1, 1))
		b.pressed.connect(_on_answer.bind(i))
		add_child(b)
		_buttons.append(b)
	_layout()

func _layout() -> void:
	var view := get_viewport_rect().size
	var w := minf(view.x - 48.0, 680.0)
	var x := (view.x - w) / 2.0
	var top := 170.0
	_counter.position = Vector2(x, top)
	_counter.size = Vector2(w, 40)
	_card.position = Vector2(x, top + 48.0)
	_card.size = Vector2(w, 300)
	_question.position = Vector2(x + 20.0, top + 58.0)
	_question.size = Vector2(w - 40.0, 280)
	var by := top + 380.0
	var bh := clampf((view.y - by - 170.0) / 4.0 - 18.0, 84.0, 130.0)
	for i in range(4):
		_buttons[i].position = Vector2(x, by + i * (bh + 18.0))
		_buttons[i].size = Vector2(w, bh)
	_verdict.position = Vector2(x, by + 4.0 * (bh + 18.0))
	_verdict.size = Vector2(w, 60)

func _show_question() -> void:
	if _index >= _questions.size():
		_finish(rival_name == "" or score >= rival_score)
		return
	var q: Dictionary = _questions[_index]
	_question.text = str(q["q"])
	var answers: Array = q["answers"]
	for i in range(4):
		# Logical order "number, answer": RTL text direction puts the number on the right for Persian.
		_buttons[i].text = "%s   %s" % [_n(i + 1), str(answers[i])]
		_buttons[i].disabled = false
		_paint(i, button_color)
	_counter.text = "%s %s / %s" % [question_word, _n(_index + 1), _n(_questions.size())]
	if mode_title != "":
		_counter.text = "%s  ·  %s" % [mode_title, _counter.text]
	_verdict.text = ""
	_time_left = seconds_per_question
	_picked = -1
	_feedback = 0.0
	_auto_delay = 0.35
	_update_hud()

func _paint(i: int, color: Color) -> void:
	for state in ["normal", "hover", "pressed", "disabled", "focus"]:
		_buttons[i].add_theme_stylebox_override(state, _style(color if state != "hover" else color.lightened(0.15), 18))

func _on_answer(i: int) -> void:
	if finished or _feedback > 0.0 or _index >= _questions.size():
		return
	_picked = i
	var q: Dictionary = _questions[_index]
	var correct := int(q["correct"])
	for b in _buttons:
		b.disabled = true
	_paint(correct, Color(0.15, 0.65, 0.35))
	if i == correct:
		_correct_count += 1
		get_tree().call_group("sina_media", "play", "pickup")
		_streak += 1
		score += 100 + int(ceil(_time_left)) * 5
		if streak_bonus and _streak > 1:
			score += 25 * (_streak - 1)
		_verdict.text = correct_text
		_verdict.add_theme_color_override("font_color", Color(0.5, 1, 0.6))
	else:
		if i >= 0:
			_paint(i, Color(0.75, 0.2, 0.25))
		lives -= 1
		_streak = 0
		get_tree().call_group("sina_media", "play", "hit")
		_verdict.text = wrong_text if i >= 0 else timeout_text
		_verdict.add_theme_color_override("font_color", Color(1, 0.5, 0.5))
		if _autotest:
			_autotest_fail("answer %d to question %d was not accepted (correct=%d)" % [i, _index + 1, correct])
			return
	_rival_turn()
	_feedback = FEEDBACK_TIME
	_update_hud()

## Seeded rival (same game every time for the same build): answers right with probability rival_skill.
func _rival_turn() -> void:
	if rival_name == "" or rival_skill <= 0.0:
		return
	_rival_state = int((_rival_state * 1103515245 + 12345) % 2147483648)
	var roll := float(_rival_state % 10000) / 10000.0
	if roll < rival_skill:
		rival_score += 100 + int(seconds_per_question * 0.5) * 5

func _physics_process(delta: float) -> void:
	_frames += 1
	if finished:
		_end_time += delta
		return
	if _autotest and _frames > 3500:
		_autotest_fail("frame budget used up at question %d" % (_index + 1))
		return
	if _feedback > 0.0:
		_feedback -= delta
		if _feedback <= 0.0:
			if lives <= 0:
				_finish(false)
				return
			_index += 1
			_show_question()
		return
	if _autotest:
		_auto_delay -= delta
		if _auto_delay <= 0.0:
			var q: Dictionary = _questions[_index]
			_buttons[int(q["correct"])].emit_signal("pressed")
		return
	_time_left -= delta
	if _time_left <= 0.0:
		_time_left = 0.0
		_on_answer(-1)
	_update_hud()
	queue_redraw()

func _process(_delta: float) -> void:
	_layout()

func _finish(did_win: bool) -> void:
	finished = true
	won = did_win
	_end_time = 0.0
	for b in _buttons:
		b.disabled = true
	if _message != null:
		var end_text := win_text if did_win else lose_text
		if not did_win and lives > 0 and rival_name != "":
			end_text = rival_win_text
		_message.text = end_text + "\n" + restart_hint
	_card.visible = false
	_question.visible = false
	_counter.visible = false
	_verdict.visible = false
	for b in _buttons:
		b.visible = false
	_update_hud()
	if did_win:
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN score=%d correct=%d" % [score, _correct_count])
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=%s questions=%d correct=%d score=%d rival=%d rtl=%s frames=%d" % [genre_tag, _questions.size(), _correct_count, score, rival_score, _rtl, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE score=%d rival=%d" % [score, rival_score])
		if _autotest:
			_autotest_fail("lost to the rival (%d vs %d)" % [score, rival_score])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=%s %s" % [genre_tag, reason])
	get_tree().quit(0)

func _input(event: InputEvent) -> void:
	if finished:
		var tap := (event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed) or (event is InputEventMouseButton and (event as InputEventMouseButton).pressed and event.device != InputEvent.DEVICE_ID_EMULATION)
		if _end_time >= 0.8 and (tap or event.is_action_pressed("ui_accept")):
			get_tree().reload_current_scene()
		return
	if _autotest or not (event is InputEventKey) or not (event as InputEventKey).pressed or (event as InputEventKey).echo:
		return
	var key := (event as InputEventKey).keycode
	if key >= KEY_1 and key <= KEY_4:
		_on_answer(int(key - KEY_1))
	elif event.is_action_pressed("ui_down"):
		_focus = (_focus + 1) % 4
		_highlight()
	elif event.is_action_pressed("ui_up"):
		_focus = (_focus + 3) % 4
		_highlight()
	elif event.is_action_pressed("ui_accept"):
		_on_answer(_focus)

func _highlight() -> void:
	if _feedback > 0.0:
		return
	for i in range(4):
		_paint(i, button_color.lightened(0.25) if i == _focus else button_color)

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s" % [score_word, _n(score)]
	if _status != null:
		_status.text = "%s  %s" % [lives_word, _n(maxi(lives, 0))]
		if rival_name != "":
			_status.text += "   %s %s  %s" % [rival_word, rival_name, _n(rival_score)]

func _draw() -> void:
	if finished or _card == null:
		return
	# Timer bar under the question card.
	var r := Rect2(_card.position + Vector2(0, _card.size.y + 10.0), Vector2(_card.size.x, 10))
	draw_rect(r, Color(1, 1, 1, 0.15))
	var t := clampf(_time_left / maxf(1.0, seconds_per_question), 0.0, 1.0)
	var fill := Rect2(r.position, Vector2(r.size.x * t, r.size.y))
	if _rtl:
		fill.position.x = r.end.x - fill.size.x
	draw_rect(fill, accent_color if t > 0.3 else Color(1, 0.4, 0.4))

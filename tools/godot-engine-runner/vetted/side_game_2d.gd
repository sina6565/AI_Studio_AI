# SINA vetted template: rules, HUD and headless self-test for the side-view
# genres: platformer2d (reach the flag) and runner2d (auto-run to the finish
# distance). Collectibles add to the score; hazards and pits cost a life.
#
# Headless self-test ("-- --sina-autotest"): an autopilot drives the real
# character through the real physics. It holds "right" and jumps when the edge
# of the platform it stands on is within edge_lookahead pixels (and there is
# another platform further on), or a hazard starts within hazard_lookahead
# pixels. These are the same rules SINA's TypeScript generator simulated when it
# built the level. SINA_AUTOTEST_PASS is printed only if the flag is reached
# with every collectible taken and no life lost; anything else prints
# SINA_AUTOTEST_FAIL with the reason.
extends Node

@export var mode: String = "platformer" # platformer, runner
@export var player_path: NodePath
@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var item_label: String = "Coins"
@export var win_text: String = "You win!"
@export var lose_text: String = "Game over"
@export var lives_word: String = "Lives"
@export var time_word: String = "Time"
@export var distance_word: String = "Distance"
@export var meter_word: String = "m"
@export var restart_hint: String = "Press Enter or tap to play again"
@export var lives: int = 3
@export var time_limit_seconds: float = 0.0
@export var start_x: float = 0.0
@export var finish_x: float = 4000.0
@export var px_per_meter: float = 50.0
@export var edge_lookahead: float = 16.0
@export var hazard_lookahead: float = 70.0

var total := 0
var collected := 0
var time_left := 0.0
var finished := false
var won := false
var _player: CharacterBody2D
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _cp_left := -1.0e9

func _ready() -> void:
	add_to_group("game_manager")
	_player = get_node_or_null(player_path) as CharacterBody2D
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	total = get_tree().get_nodes_in_group("collectible").size()
	time_left = time_limit_seconds
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	if _autotest and _player != null:
		_player.set("ai_active", true)
	if _message != null:
		_message.text = ""
	_update_hud()
	print("SINA_GAME_READY genre=%s total=%d" % [("runner2d" if mode == "runner" else "platformer2d"), total])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

func _half() -> Vector2:
	var size = _player.get("body_size")
	if size is Vector2:
		return (size as Vector2) / 2.0
	return Vector2(18, 24)

func on_collected(_item: Node) -> void:
	if finished:
		return
	collected += 1
	_update_hud()

func on_hazard(_hazard: Node) -> void:
	_lose_life("hazard")

func on_fell() -> void:
	_lose_life("fell")

func on_goal(_goal: Node) -> void:
	if finished:
		return
	if _autotest and collected < total:
		_autotest_fail("goal reached with %d/%d collectibles" % [collected, total])
		return
	_finish(true)

func _lose_life(reason: String) -> void:
	if finished or _player == null:
		return
	if float(_player.get("blink")) > 0.0:
		# Still invulnerable after a respawn: no life is lost, but a fall must
		# always bring the character back (found by the soak test: falling into
		# a pit while blinking used to fall forever).
		if reason == "fell":
			_player.call("respawn")
		return
	if _autotest:
		_autotest_fail("%s at x=%d frame=%d" % [reason, int(_player.global_position.x), _frames])
		return
	lives -= 1
	get_tree().call_group("sina_media", "play", "hit")
	if lives <= 0:
		lives = 0
		_finish(false)
	else:
		_player.call("respawn")
	_update_hud()

func _finish(did_win: bool) -> void:
	finished = true
	won = did_win
	_end_time = 0.0
	if _player != null:
		_player.set("frozen", true)
	if _message != null:
		_message.text = (win_text if did_win else lose_text) + "\n" + restart_hint
	_update_hud()
	if did_win:
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN collected=%d total=%d" % [collected, total])
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=%s collected=%d total=%d frames=%d" % [("runner2d" if mode == "runner" else "platformer2d"), collected, total, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE collected=%d total=%d" % [collected, total])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL %s" % reason)
	get_tree().quit(0)

func _physics_process(delta: float) -> void:
	if _player == null:
		return
	if finished:
		_end_time += delta
		return
	_frames += 1
	if time_limit_seconds > 0.0:
		time_left -= delta
		if time_left <= 0.0:
			time_left = 0.0
			if _autotest:
				_autotest_fail("time limit")
			else:
				_finish(false)
			return
	_track_and_autopilot()
	if _frames % 6 == 0:
		_update_hud()

func _track_and_autopilot() -> void:
	var jump := false
	if _player.is_on_floor():
		var half := _half()
		var feet := _player.global_position.y + half.y
		var left := _player.global_position.x - half.x
		var front := _player.global_position.x + half.x
		var support := Rect2()
		var found := false
		var solids := get_tree().get_nodes_in_group("solid")
		for node in solids:
			var r: Rect2 = node.call("rect")
			if r.position.x < front and r.end.x > left and absf(r.position.y - feet) < 3.0:
				support = r
				found = true
		if found:
			if support.position.x > _cp_left:
				_cp_left = support.position.x
				_player.set("checkpoint", Vector2(support.position.x + 30.0 + half.x, support.position.y - half.y - 1.0))
			var further := false
			for node in solids:
				var r2: Rect2 = node.call("rect")
				if r2.position.x >= support.end.x - 1.0:
					further = true
			if further and support.end.x - front <= edge_lookahead:
				jump = true
		for node in get_tree().get_nodes_in_group("hazard"):
			var hr: Rect2 = node.call("rect")
			var d := hr.position.x - front
			if d >= -2.0 and d <= hazard_lookahead:
				jump = true
	if _autotest:
		_player.set("ai_jump", jump)

func _input(event: InputEvent) -> void:
	if not finished or _end_time < 0.8:
		return
	var restart := false
	if event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed:
		restart = true
	elif event.is_action_pressed("ui_accept"):
		restart = true
	if restart:
		get_tree().reload_current_scene()

func _update_hud() -> void:
	if _score != null:
		if mode == "runner":
			var dist := 0
			if _player != null:
				dist = int(clampf((_player.global_position.x - start_x) / px_per_meter, 0.0, (finish_x - start_x) / px_per_meter))
			_score.text = "%s  %s / %s %s" % [distance_word, _n(dist), _n(int((finish_x - start_x) / px_per_meter)), meter_word]
		else:
			_score.text = "%s  %s / %s" % [item_label, _n(collected), _n(total)]
	if _status != null:
		var text := "%s  %s" % [lives_word, _n(lives)]
		if mode == "runner" and total > 0:
			text = "%s  %s    %s" % [item_label, _n(collected), text]
		if time_limit_seconds > 0.0:
			text += "    %s  %s" % [time_word, _n(int(ceil(time_left)))]
		_status.text = text

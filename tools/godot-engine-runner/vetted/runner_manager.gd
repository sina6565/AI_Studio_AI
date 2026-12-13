# SINA vetted template: lane-runner (runner3d) rules, HUD and headless self-test.
#
# Win: reach the finish line (finish_z). Lose: hit an obstacle (tap / Enter retries).
# With "-- --sina-autotest" the hero's autopilot drives; reaching the finish
# prints SINA_AUTOTEST_PASS genre=runner3d, a crash prints SINA_AUTOTEST_FAIL.
extends Node

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var message_label_path: NodePath
@export var player_path: NodePath
@export var finish_z: float = -300.0
@export var item_label: String = "Coins"
@export var win_text: String = "You made it!"
@export var lose_text: String = "Game over"
@export var distance_word: String = "Distance"
@export var meter_word: String = "m"
@export var restart_hint: String = "Press Enter or tap to play again"

var pickups := 0
var total_pickups := 0
var finished := false
var crashed := false
var _hud: Node
var _label: Label
var _message: Label
var _player: Node3D
var _autotest := false
var _no_quit := false
var _frames := 0

func _ready() -> void:
	add_to_group("game_manager")
	_hud = get_node_or_null(hud_path)
	_label = get_node_or_null(score_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	_player = get_node_or_null(player_path) as Node3D
	total_pickups = get_tree().get_nodes_in_group("runner_pickup").size()
	var args := OS.get_cmdline_user_args()
	_autotest = args.has("--sina-autotest")
	_no_quit = args.has("--sina-no-quit")
	if _message:
		_message.text = ""
	_update_hud()
	print("SINA_GAME_READY genre=runner3d pickups=%d finish=%d" % [total_pickups, int(-finish_z)])

func _num(value: int) -> String:
	if _hud and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

func on_pickup(_item: Node) -> void:
	if finished or crashed:
		return
	pickups += 1
	_update_hud()

func on_crash(obstacle: Node) -> void:
	if finished or crashed:
		return
	crashed = true
	get_tree().call_group("sina_media", "play", "hit")
	if _player:
		_player.call("crash")
	var kind := str(obstacle.get("kind")) if obstacle else "?"
	get_tree().call_group("sina_media", "play", "lose")
	print("SINA_GAME_LOSE kind=%s distance=%d" % [kind, int(_distance())])
	_update_hud()
	if _message:
		_message.text = lose_text + "\n" + restart_hint
	if _autotest:
		print("SINA_AUTOTEST_FAIL genre=runner3d crash kind=%s distance=%d frames=%d" % [kind, int(_distance()), _frames])
		if not _no_quit:
			get_tree().quit(0)

func _distance() -> float:
	return maxf(0.0, -_player.position.z) if _player else 0.0

func _physics_process(_delta: float) -> void:
	if finished or crashed or _player == null:
		return
	_frames += 1
	if _player.position.z <= finish_z:
		finished = true
		_player.call("stop")
		_update_hud()
		if _message:
			_message.text = win_text + "\n" + restart_hint
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN pickups=%d total=%d" % [pickups, total_pickups])
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=runner3d pickups=%d total=%d frames=%d" % [pickups, total_pickups, _frames])
			if not _no_quit:
				get_tree().quit(0)
		return
	if _frames % 6 == 0:
		_update_hud()

func _unhandled_input(event: InputEvent) -> void:
	if not (crashed or finished) or _autotest:
		return
	if event.is_action_pressed("ui_accept") or (event is InputEventScreenTouch and event.pressed):
		get_tree().reload_current_scene()

func _update_hud() -> void:
	if _label == null:
		return
	_label.text = "%s  %s    %s  %s %s" % [item_label, _num(pickups), distance_word, _num(int(_distance())), meter_word]

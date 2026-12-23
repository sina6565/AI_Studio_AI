# SINA vetted template: collect-all game rules (genre arena3d), HUD and headless self-test.
# Text exports (item_label, win_text, lose_text) may be Persian; the HUD layer
# (hud.gd) loads the bundled Vazirmatn font so Godot shapes it right-to-left.
#
# After a win or a timeout, Enter (ui_accept) or a screen tap reloads the scene
# so the game can be played again (the headless self-test never restarts).
#
# Headless self-test: run the scene with "-- --sina-autotest". The manager then
# moves the player onto every collectible in turn and prints SINA_AUTOTEST_PASS
# when the win condition fires, so CI can prove the game is winnable.
extends Node

@export var hud_label_path: NodePath
@export var player_path: NodePath
@export var item_label: String = "Cores"
@export var win_text: String = "You win!"
@export var lose_text: String = "Time's up!"
@export var time_limit_seconds: float = 0.0
@export var restart_hint: String = "Press Enter or tap to play again"

var total := 0
var collected := 0
var time_left := 0.0
var finished := false
var _label: Label
var _player: Node3D
var _autotest := false
var _autotest_frame := 0
var _end_time := 0.0

func _ready() -> void:
	add_to_group("game_manager")
	_label = get_node_or_null(hud_label_path) as Label
	_player = get_node_or_null(player_path) as Node3D
	total = get_tree().get_nodes_in_group("collectible").size()
	time_left = time_limit_seconds
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_update_hud()
	print("SINA_GAME_READY total=%d" % total)

func on_collected(_item: Node) -> void:
	if finished:
		return
	collected += 1
	_update_hud()
	if collected >= total:
		finished = true
		_update_hud()
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN collected=%d" % collected)
		if _autotest:
			print("SINA_AUTOTEST_PASS collected=%d total=%d" % [collected, total])
			get_tree().quit(0)

func _process(delta: float) -> void:
	if finished:
		_end_time += delta
		return
	if time_limit_seconds > 0.0:
		time_left -= delta
		if time_left <= 0.0:
			time_left = 0.0
			finished = true
			get_tree().call_group("sina_media", "play", "lose")
			print("SINA_GAME_TIMEOUT collected=%d total=%d" % [collected, total])
		_update_hud()

func _physics_process(_delta: float) -> void:
	if not _autotest or finished or _player == null:
		return
	_autotest_frame += 1
	if _autotest_frame % 4 != 0:
		return
	var items := get_tree().get_nodes_in_group("collectible")
	for item in items:
		if item is Node3D and not item.is_queued_for_deletion():
			_player.global_position = (item as Node3D).global_position
			break

func _unhandled_input(event: InputEvent) -> void:
	if not finished or _autotest or _end_time < 0.8:
		return
	var tap := event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed
	if tap or event.is_action_pressed("ui_accept"):
		get_tree().reload_current_scene()

func _update_hud() -> void:
	if _label == null:
		return
	var text := "%s  %d / %d" % [item_label, collected, total]
	if time_limit_seconds > 0.0:
		text += "    %ds" % int(ceil(time_left))
	if finished:
		text += "    " + (win_text if collected >= total else lose_text)
		text += "    " + restart_hint
	_label.text = text

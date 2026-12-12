# SINA vetted template: runner obstacle. kind = "low" (jump), "high" (slide) or "block" (change lane).
# The hit test uses positions only, so it is identical in the browser and headless.
extends Node3D

@export var kind: String = "block"
@export var depth: float = 0.6

var _player: Node3D
var _done := false

func _ready() -> void:
	add_to_group("runner_obstacle")

func _physics_process(_delta: float) -> void:
	if _done:
		return
	if _player == null:
		_player = get_tree().get_first_node_in_group("runner_player") as Node3D
		if _player == null:
			return
	if not _player.get("running"):
		return
	var dz: float = absf(_player.position.z - position.z)
	if dz > depth * 0.5 + 0.3:
		if _player.position.z < position.z - 2.0:
			_done = true
		return
	var lane_width: float = float(_player.get("lane_width"))
	if absf(_player.position.x - position.x) >= lane_width * 0.45:
		return
	var hit := true
	if kind == "low":
		hit = float(_player.call("feet_height")) < 0.85
	elif kind == "high":
		hit = not bool(_player.get("sliding"))
	if hit:
		_done = true
		get_tree().call_group("game_manager", "on_crash", self)

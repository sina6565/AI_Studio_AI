# SINA vetted template: runner pickup (coin). Collected when the hero passes through it.
extends Node3D

@export var spin_speed: float = 3.0

var _player: Node3D
var _taken := false

func _ready() -> void:
	add_to_group("runner_pickup")

func _process(delta: float) -> void:
	rotate_y(spin_speed * delta)

func _physics_process(_delta: float) -> void:
	if _taken:
		return
	if _player == null:
		_player = get_tree().get_first_node_in_group("runner_player") as Node3D
		if _player == null:
			return
	var p := _player.position
	if absf(p.z - position.z) < 0.8 and absf(p.x - position.x) < 0.9 and position.y - p.y > -0.6 and position.y - p.y < 2.4:
		_taken = true
		get_tree().call_group("game_manager", "on_pickup", self)
		get_tree().call_group("sina_media", "play", "pickup")
		queue_free()

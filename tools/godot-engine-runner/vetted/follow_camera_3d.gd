# SINA vetted template: smooth follow camera.
extends Camera3D

@export var target_path: NodePath
@export var offset: Vector3 = Vector3(0, 9, 11)
@export var smoothing: float = 5.0

var _target: Node3D

func _ready() -> void:
	_target = get_node_or_null(target_path) as Node3D
	if _target:
		global_position = _target.global_position + offset
		look_at(_target.global_position, Vector3.UP)

func _process(delta: float) -> void:
	if _target == null:
		return
	var goal := _target.global_position + offset
	global_position = global_position.lerp(goal, clampf(smoothing * delta, 0.0, 1.0))
	look_at(_target.global_position, Vector3.UP)

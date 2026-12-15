# SINA vetted template: rotating decoration or hazard.
extends Node3D

@export var degrees_per_second: Vector3 = Vector3(0, 45, 0)

func _process(delta: float) -> void:
	rotation_degrees += degrees_per_second * delta

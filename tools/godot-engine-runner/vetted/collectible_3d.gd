# SINA vetted template: spinning pickup that reports to the game manager.
extends Area3D

@export var spin_speed: float = 2.0
@export var bob_height: float = 0.25

var _base_y := 0.0
var _t := 0.0
var _taken := false

func _ready() -> void:
	add_to_group("collectible")
	_base_y = position.y
	_t = position.x * 0.37 + position.z * 0.11
	body_entered.connect(_on_body_entered)

func _process(delta: float) -> void:
	_t += delta
	rotate_y(spin_speed * delta)
	position.y = _base_y + sin(_t * 2.5) * bob_height

func _on_body_entered(body: Node) -> void:
	if _taken or not body.is_in_group("player"):
		return
	_taken = true
	get_tree().call_group("game_manager", "on_collected", self)
	get_tree().call_group("sina_media", "play", "pickup")
	queue_free()

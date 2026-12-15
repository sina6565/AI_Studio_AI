# SINA vetted template: third-person-style character controller (keyboard + touch).
extends CharacterBody3D

@export var move_speed: float = 6.0
@export var jump_velocity: float = 5.0
@export var fall_limit: float = -20.0

var _spawn := Vector3.ZERO
var _touch_dir := Vector2.ZERO
var _touch_origin := Vector2.ZERO
var _touching := false

func _ready() -> void:
	add_to_group("player")
	_spawn = global_position

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		_touching = event.pressed
		_touch_origin = event.position
		if not event.pressed:
			_touch_dir = Vector2.ZERO
	elif event is InputEventScreenDrag and _touching:
		var delta: Vector2 = event.position - _touch_origin
		_touch_dir = delta.limit_length(80.0) / 80.0

func _physics_process(delta: float) -> void:
	var gravity := float(ProjectSettings.get_setting("physics/3d/default_gravity", 9.8))
	if not is_on_floor():
		velocity.y -= gravity * delta
	elif Input.is_action_just_pressed("ui_accept"):
		velocity.y = jump_velocity
		get_tree().call_group("sina_media", "play", "jump")
	var input_dir := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	if input_dir == Vector2.ZERO:
		input_dir = _touch_dir
	var direction := Vector3(input_dir.x, 0.0, input_dir.y)
	if direction.length_squared() > 1.0:
		direction = direction.normalized()
	velocity.x = direction.x * move_speed
	velocity.z = direction.z * move_speed
	move_and_slide()
	if global_position.y < fall_limit:
		respawn()

func respawn() -> void:
	global_position = _spawn
	velocity = Vector3.ZERO

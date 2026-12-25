# SINA vetted template: third-person-style character controller (keyboard + touch).
#
# Controls upgrade 2026-12-25 (ported from the owner's SINA-3D-ENGINE SDK
# character model, sina6565/SINA-3D-ENGINE packages/adapters/godot
# sdk-backend.ts, plus standard platformer feel):
#  - WASD as well as the arrow keys (SDK input actions bind both), Space/Enter to jump
#  - ground acceleration / braking instead of instant velocity (no ice, no jerk)
#  - coyote time: a jump still works just after running off a ledge
#  - jump buffer: a jump pressed just before landing fires on landing
#  - variable jump: releasing jump early makes a shorter hop
# The exported settings and the respawn below the fall limit are unchanged.
extends CharacterBody3D

@export var move_speed: float = 6.0
@export var jump_velocity: float = 5.0
@export var fall_limit: float = -20.0
@export var ground_accel: float = 45.0
@export var air_accel: float = 18.0
@export var coyote_time: float = 0.12
@export var jump_buffer_time: float = 0.12

var _spawn := Vector3.ZERO
var _touch_dir := Vector2.ZERO
var _touch_origin := Vector2.ZERO
var _touching := false
var _coyote := 0.0
var _buffer := 0.0
var _jumping := false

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

func _key(k: Key) -> float:
	return 1.0 if Input.is_physical_key_pressed(k) else 0.0

func _input_vector() -> Vector2:
	var v := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var wasd := Vector2(_key(KEY_D) - _key(KEY_A), _key(KEY_S) - _key(KEY_W))
	if wasd != Vector2.ZERO:
		v = (v + wasd).limit_length(1.0)
	if v == Vector2.ZERO:
		v = _touch_dir
	return v

func _physics_process(delta: float) -> void:
	var gravity := float(ProjectSettings.get_setting("physics/3d/default_gravity", 9.8))
	if is_on_floor():
		_coyote = coyote_time
		_jumping = false
	else:
		_coyote = maxf(0.0, _coyote - delta)
		velocity.y -= gravity * delta
	if Input.is_action_just_pressed("ui_accept"):
		_buffer = jump_buffer_time
	else:
		_buffer = maxf(0.0, _buffer - delta)
	if _buffer > 0.0 and _coyote > 0.0 and jump_velocity > 0.0:
		velocity.y = jump_velocity
		_buffer = 0.0
		_coyote = 0.0
		_jumping = true
		get_tree().call_group("sina_media", "play", "jump")
	# Variable jump height: let go early for a short hop.
	if _jumping and velocity.y > 0.0 and not Input.is_action_pressed("ui_accept"):
		velocity.y *= 0.55
		_jumping = false
	var input_dir := _input_vector()
	var direction := Vector3(input_dir.x, 0.0, input_dir.y)
	if direction.length_squared() > 1.0:
		direction = direction.normalized()
	var target := direction * move_speed
	var accel := ground_accel if is_on_floor() else air_accel
	var flat := Vector2(velocity.x, velocity.z).move_toward(Vector2(target.x, target.z), accel * delta)
	velocity.x = flat.x
	velocity.z = flat.y
	move_and_slide()
	if global_position.y < fall_limit:
		respawn()

func respawn() -> void:
	global_position = _spawn
	velocity = Vector3.ZERO

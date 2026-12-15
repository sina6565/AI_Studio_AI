# SINA vetted template: lane runner hero (keyboard + swipe), kinematic and deterministic.
#
# Runs forward along -Z on N lanes. Left/right change lane, up/accept jumps,
# down slides (or fast-falls in the air). Obstacles and pickups test the hero
# by position (see runner_obstacle.gd / runner_pickup.gd), so play is the same
# on every machine and in headless runs.
#
# Headless self-test: with "-- --sina-autotest" an autopilot reads the
# obstacles ahead and jumps, slides or changes lane, so CI can prove the
# generated track can be finished.
extends Node3D

@export var forward_speed: float = 10.0
@export var max_speed: float = 16.0
@export var speed_gain: float = 0.15
@export var lane_width: float = 2.0
@export var lane_count: int = 3
@export var lane_change_speed: float = 14.0
@export var jump_velocity: float = 7.5
@export var gravity: float = 21.5
@export var slide_time: float = 0.8

var speed := 0.0
var lane := 1
var vertical_velocity := 0.0
var sliding := false
var running := false
var crashed := false
var _slide_left := 0.0
var _autotest := false
var _touch_start := Vector2.ZERO
var _touching := false
var _body: Node3D

func _ready() -> void:
	add_to_group("player")
	add_to_group("runner_player")
	lane = int(lane_count / 2)
	position.x = lane_x(lane)
	speed = forward_speed
	running = true
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_body = get_node_or_null("Body") as Node3D

func lane_x(index: int) -> float:
	return (float(index) - float(lane_count - 1) / 2.0) * lane_width

func is_grounded() -> bool:
	return position.y <= 0.0001 and vertical_velocity <= 0.0

func feet_height() -> float:
	return position.y

func move_lane(step: int) -> void:
	if not running:
		return
	lane = clampi(lane + step, 0, lane_count - 1)

func jump() -> void:
	if not running or not is_grounded():
		return
	sliding = false
	_slide_left = 0.0
	vertical_velocity = jump_velocity
	get_tree().call_group("sina_media", "play", "jump")

func slide() -> void:
	if not running:
		return
	if not is_grounded():
		vertical_velocity = -jump_velocity * 1.4
	sliding = true
	_slide_left = slide_time

func crash() -> void:
	if crashed:
		return
	crashed = true
	running = false

func stop() -> void:
	running = false

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		match (event as InputEventKey).keycode:
			KEY_A:
				move_lane(-1)
			KEY_D:
				move_lane(1)
			KEY_W:
				jump()
			KEY_S:
				slide()
	elif event is InputEventScreenTouch:
		if event.pressed:
			_touching = true
			_touch_start = event.position
		elif _touching:
			_touching = false
			var d: Vector2 = event.position - _touch_start
			if d.length() < 24.0:
				jump()
			elif absf(d.x) > absf(d.y):
				move_lane(1 if d.x > 0.0 else -1)
			elif d.y < 0.0:
				jump()
			else:
				slide()

func _physics_process(delta: float) -> void:
	if not running:
		return
	if Input.is_action_just_pressed("ui_left"):
		move_lane(-1)
	if Input.is_action_just_pressed("ui_right"):
		move_lane(1)
	if Input.is_action_just_pressed("ui_up") or Input.is_action_just_pressed("ui_accept"):
		jump()
	if Input.is_action_just_pressed("ui_down"):
		slide()
	if _autotest:
		_autopilot()
	speed = minf(max_speed, speed + speed_gain * delta)
	position.z -= speed * delta
	position.x = move_toward(position.x, lane_x(lane), lane_change_speed * delta)
	if position.y > 0.0 or vertical_velocity > 0.0:
		vertical_velocity -= gravity * delta
		position.y = maxf(0.0, position.y + vertical_velocity * delta)
		if position.y <= 0.0:
			vertical_velocity = 0.0
	if sliding:
		_slide_left -= delta
		if _slide_left <= 0.0:
			sliding = false
	if _body:
		_body.scale = Vector3(1.0, 0.45 if sliding else 1.0, 1.0)

# ---------- headless self-test autopilot ----------

func _obstacles_in(lane_index: int, from_dist: float, to_dist: float) -> Array:
	var found := []
	for o in get_tree().get_nodes_in_group("runner_obstacle"):
		var n := o as Node3D
		if n == null or not is_instance_valid(n):
			continue
		var ahead := position.z - n.position.z
		if ahead < from_dist or ahead > to_dist:
			continue
		if absf(n.position.x - lane_x(lane_index)) < lane_width * 0.5:
			found.append(n)
	return found

func _lane_blocked(lane_index: int, row_ahead: float) -> bool:
	for n in _obstacles_in(lane_index, row_ahead - 1.6, row_ahead + 1.6):
		if str(n.get("kind")) == "block":
			return true
	return false

func _autopilot() -> void:
	var look := speed * 0.75 + 3.0
	var ahead_list := _obstacles_in(lane, -0.2, look)
	var nearest: Node3D = null
	var nearest_dist := 1e9
	for n in ahead_list:
		var dist: float = position.z - (n as Node3D).position.z
		if dist < nearest_dist:
			nearest_dist = dist
			nearest = n
	if nearest == null:
		return
	var kind := str(nearest.get("kind"))
	if kind == "block":
		var best := -1
		for step in [-1, 1, -2, 2]:
			var target: int = lane + step
			if target < 0 or target >= lane_count:
				continue
			# A two-lane move crosses the middle lane well before the row, so only the target lane must be free.
			if not _lane_blocked(target, nearest_dist):
				best = target
				break
		if best >= 0:
			lane = best
	elif kind == "low":
		if nearest_dist <= speed * 0.34 + 0.4:
			jump()
	elif kind == "high":
		if nearest_dist <= speed * 0.3 + 0.6 and not sliding:
			slide()

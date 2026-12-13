# SINA vetted template: side-view 2D character (platformer2d and runner2d).
#
# Keyboard: arrows / A-D to run, Space / Up / W to jump. Touch: on-screen
# buttons press the same actions (touch_button.gd). With auto_run the character
# always runs right (runner2d). The physics are deliberately simple and fixed
# (constant run speed, fixed jump impulse, constant gravity, 60 Hz) so SINA's
# TypeScript level generator can simulate every jump before the level is built.
extends CharacterBody2D

@export var run_speed: float = 300.0
@export var jump_velocity: float = 600.0
@export var gravity: float = 1500.0
@export var auto_run: bool = false
@export var body_size: Vector2 = Vector2(36, 48)
@export var color: Color = Color(1, 0.8, 0.4)
@export var fall_limit: float = 1200.0

## Set by the game manager during the headless self-test (autopilot).
var ai_active := false
var ai_jump := false
var frozen := false
var checkpoint := Vector2.ZERO
var blink := 0.0
var _facing := 1.0
var _fell := false
var _sprite: Texture2D = null

func _ready() -> void:
	add_to_group("player")
	checkpoint = global_position
	_sprite = _media_texture("player")
	if _sprite != null:
		texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST

func _physics_process(delta: float) -> void:
	if blink > 0.0:
		blink -= delta
	if frozen:
		velocity = Vector2.ZERO
		return
	var dir := 0.0
	if auto_run or ai_active:
		dir = 1.0
	else:
		dir = Input.get_axis("ui_left", "ui_right")
		if Input.is_key_pressed(KEY_A):
			dir -= 1.0
		if Input.is_key_pressed(KEY_D):
			dir += 1.0
		dir = clampf(dir, -1.0, 1.0)
	var want_jump := false
	if ai_active:
		want_jump = ai_jump
	else:
		want_jump = Input.is_action_pressed("ui_accept") or Input.is_action_pressed("ui_up") or Input.is_key_pressed(KEY_W)
	if not is_on_floor():
		velocity.y += gravity * delta
	elif want_jump:
		velocity.y = -jump_velocity
		get_tree().call_group("sina_media", "play", "jump")
	velocity.x = dir * run_speed
	if dir != 0.0:
		_facing = signf(dir)
	move_and_slide()
	queue_redraw()
	if global_position.y > fall_limit and not _fell:
		_fell = true
		get_tree().call_group("game_manager", "on_fell")

func respawn() -> void:
	global_position = checkpoint
	velocity = Vector2.ZERO
	_fell = false
	blink = 1.2

func _draw() -> void:
	var alpha := 1.0
	if blink > 0.0 and int(blink * 10.0) % 2 == 0:
		alpha = 0.35
	if _sprite != null:
		# Pixel-art hero, feet on the collision box bottom, mirrored to face the run direction.
		var h := body_size.y + 6.0
		var w := h * float(_sprite.get_width()) / float(_sprite.get_height())
		draw_set_transform(Vector2.ZERO, 0.0, Vector2(_facing, 1.0))
		draw_texture_rect(_sprite, Rect2(Vector2(-w / 2.0, body_size.y / 2.0 - h), Vector2(w, h)), false, Color(1, 1, 1, alpha))
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		return
	var c := Color(color.r, color.g, color.b, alpha)
	var r := Rect2(-body_size / 2.0, body_size)
	draw_rect(r, c)
	draw_rect(Rect2(r.position, Vector2(body_size.x, 6.0)), c.lightened(0.35))
	var eye_x := 6.0 * _facing
	draw_circle(Vector2(eye_x - 5.0, -body_size.y * 0.18), 4.0, Color(1, 1, 1, alpha))
	draw_circle(Vector2(eye_x + 5.0, -body_size.y * 0.18), 4.0, Color(1, 1, 1, alpha))
	draw_circle(Vector2(eye_x - 4.0 + _facing, -body_size.y * 0.18), 2.0, Color(0, 0, 0, alpha))
	draw_circle(Vector2(eye_x + 6.0 + _facing, -body_size.y * 0.18), 2.0, Color(0, 0, 0, alpha))

## Sprite from the procedural media layer (sina_media.gd), or null: then the shapes below are drawn.
func _media_texture(sprite: String) -> Texture2D:
	var media := get_tree().get_first_node_in_group("sina_media")
	if media == null:
		return null
	return media.call("texture", sprite) as Texture2D

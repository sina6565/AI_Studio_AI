# SINA vetted template: top-down 2D character (topdown_shooter2d).
# Keyboard: arrows / WASD move. Touch: on-screen direction buttons press the
# same actions. Aiming and firing are handled by the shooter game manager.
extends CharacterBody2D

@export var move_speed: float = 260.0
@export var radius: float = 20.0
@export var color: Color = Color(0.4, 0.9, 1.0)

var ai_active := false
var aim := Vector2.RIGHT
var frozen := false
var blink := 0.0

func _ready() -> void:
	add_to_group("player")

func _physics_process(delta: float) -> void:
	if blink > 0.0:
		blink -= delta
	queue_redraw()
	if frozen or ai_active:
		velocity = Vector2.ZERO
		return
	var dir := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var keys := Vector2.ZERO
	if Input.is_key_pressed(KEY_A):
		keys.x -= 1.0
	if Input.is_key_pressed(KEY_D):
		keys.x += 1.0
	if Input.is_key_pressed(KEY_W):
		keys.y -= 1.0
	if Input.is_key_pressed(KEY_S):
		keys.y += 1.0
	dir += keys
	if dir.length() > 1.0:
		dir = dir.normalized()
	velocity = dir * move_speed
	move_and_slide()

func _draw() -> void:
	var alpha := 1.0
	if blink > 0.0 and int(blink * 10.0) % 2 == 0:
		alpha = 0.35
	var c := Color(color.r, color.g, color.b, alpha)
	draw_line(Vector2.ZERO, aim * radius * 1.6, Color(0.9, 0.9, 0.95, alpha), 8.0)
	draw_circle(Vector2.ZERO, radius, c)
	draw_circle(Vector2.ZERO, radius * 0.55, c.lightened(0.35))

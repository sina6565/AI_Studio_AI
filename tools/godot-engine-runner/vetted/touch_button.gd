# SINA vetted template: on-screen touch button for mobile play.
#
# Multi-touch aware (each finger is tracked by its index), so a player can hold
# "right" and tap "jump" at the same time. While a finger is on the button the
# input action is pressed, exactly like the keyboard key. Only a fixed set of
# actions can be driven. Hidden on desktop until the first touch.
extends Control

const ALLOWED_ACTIONS := ["ui_left", "ui_right", "ui_up", "ui_down", "ui_accept", "sina_fire"]

@export var action: String = "ui_accept"
@export var icon: String = "jump" # left, right, up, down, jump, fire
@export var tint: Color = Color(1, 1, 1, 0.85)
@export var always_visible: bool = false

var _fingers := {}
var _down := false

func _ready() -> void:
	add_to_group("sina_touch")
	if not ALLOWED_ACTIONS.has(action):
		action = "ui_accept"
	if not InputMap.has_action(action):
		InputMap.add_action(action)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = always_visible or OS.has_feature("mobile") or OS.has_feature("web_android") or OS.has_feature("web_ios")

func reveal() -> void:
	visible = true

func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var touch := event as InputEventScreenTouch
		if touch.pressed:
			if not visible:
				get_tree().call_group("sina_touch", "reveal")
			if get_global_rect().has_point(touch.position):
				_fingers[touch.index] = true
		else:
			_fingers.erase(touch.index)
		_sync()
	elif event is InputEventScreenDrag:
		var drag := event as InputEventScreenDrag
		if get_global_rect().has_point(drag.position):
			_fingers[drag.index] = true
		else:
			_fingers.erase(drag.index)
		_sync()

func _sync() -> void:
	var down := not _fingers.is_empty()
	if down == _down:
		return
	_down = down
	if down:
		Input.action_press(action)
	else:
		Input.action_release(action)
	queue_redraw()

func _exit_tree() -> void:
	if _down:
		Input.action_release(action)

func _draw() -> void:
	var c := size / 2.0
	var r := minf(size.x, size.y) / 2.0
	var bg := Color(0, 0, 0, 0.45 if not _down else 0.7)
	draw_circle(c, r, bg)
	draw_arc(c, r - 2.0, 0.0, TAU, 48, tint, 3.0, true)
	var s := r * 0.45
	var pts := PackedVector2Array()
	match icon:
		"left":
			pts = PackedVector2Array([c + Vector2(-s, 0), c + Vector2(s * 0.6, -s), c + Vector2(s * 0.6, s)])
		"right":
			pts = PackedVector2Array([c + Vector2(s, 0), c + Vector2(-s * 0.6, -s), c + Vector2(-s * 0.6, s)])
		"down":
			pts = PackedVector2Array([c + Vector2(0, s), c + Vector2(-s, -s * 0.6), c + Vector2(s, -s * 0.6)])
		"fire":
			draw_circle(c, s * 0.9, tint)
			draw_circle(c, s * 0.45, bg)
			return
		_:
			pts = PackedVector2Array([c + Vector2(0, -s), c + Vector2(-s, s * 0.6), c + Vector2(s, s * 0.6)])
	draw_colored_polygon(pts, tint)

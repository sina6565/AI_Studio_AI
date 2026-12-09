# SINA vetted template: finish flag. Reaching it wins a platformer or runner level.
extends Area2D

@export var height: float = 160.0
@export var color: Color = Color(0.3, 1, 0.5)

var _t := 0.0

func _ready() -> void:
	add_to_group("goal")
	body_entered.connect(_on_body_entered)

func _process(delta: float) -> void:
	_t += delta
	queue_redraw()

func _on_body_entered(body: Node) -> void:
	if body.is_in_group("player"):
		get_tree().call_group("game_manager", "on_goal", self)

func _draw() -> void:
	var bottom := height / 2.0
	var top := -height / 2.0
	draw_line(Vector2(0, bottom), Vector2(0, top), Color(0.95, 0.95, 0.95), 5.0)
	var wave := sin(_t * 4.0) * 6.0
	draw_colored_polygon(PackedVector2Array([Vector2(2, top), Vector2(64, top + 18 + wave), Vector2(2, top + 40)]), color)
	draw_circle(Vector2(0, top), 6.0, Color(1, 0.9, 0.3))

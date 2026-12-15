# SINA vetted template: 2D collectible that reports to the game manager.
extends Area2D

@export var radius: float = 14.0
@export var color: Color = Color(1, 0.85, 0.2)
@export var shape: String = "sphere" # sphere (coin), torus (ring), box (gem), prism (star)

var _t := 0.0
var _taken := false

func _ready() -> void:
	add_to_group("collectible")
	_t = position.x * 0.013
	body_entered.connect(_on_body_entered)

func _process(delta: float) -> void:
	_t += delta
	queue_redraw()

func _on_body_entered(body: Node) -> void:
	if _taken or not body.is_in_group("player"):
		return
	_taken = true
	get_tree().call_group("game_manager", "on_collected", self)
	queue_free()

func _draw() -> void:
	var c := Vector2(0, sin(_t * 3.0) * 3.0)
	var glow := Color(color.r, color.g, color.b, 0.25)
	draw_circle(c, radius * 1.35, glow)
	match shape:
		"torus":
			draw_arc(c, radius * 0.8, 0.0, TAU, 32, color, radius * 0.35, true)
		"box":
			var d := radius * 0.95
			draw_colored_polygon(PackedVector2Array([c + Vector2(0, -d), c + Vector2(d, 0), c + Vector2(0, d), c + Vector2(-d, 0)]), color)
		"prism":
			var pts := PackedVector2Array()
			for i in range(10):
				var a := -PI / 2.0 + i * PI / 5.0
				var rr := radius if i % 2 == 0 else radius * 0.45
				pts.append(c + Vector2(cos(a), sin(a)) * rr)
			draw_colored_polygon(pts, color)
		_:
			draw_circle(c, radius, color)
			draw_circle(c + Vector2(-radius * 0.3, -radius * 0.3), radius * 0.3, Color(1, 1, 1, 0.6))

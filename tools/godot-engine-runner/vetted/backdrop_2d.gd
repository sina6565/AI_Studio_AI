# SINA vetted template: procedural parallax backdrop (no image assets).
#
# Put it inside a CanvasLayer with a negative layer. It draws a sky gradient
# and a seeded silhouette (stars, hills, dunes, waves or a skyline) that drifts
# slower than the camera, so 2D levels have depth without any texture files.
extends Node2D

@export var sky_top: Color = Color(0.05, 0.07, 0.15)
@export var sky_bottom: Color = Color(0.15, 0.2, 0.35)
@export var far_color: Color = Color(0.2, 0.25, 0.4)
@export var detail_color: Color = Color(1, 1, 1, 0.8)
@export var style: String = "stars" # stars, hills, dunes, waves, city
@export var seed_value: int = 1
@export var parallax: float = 0.25

var _points: Array[Vector2] = []

func _ready() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	for i in range(90):
		_points.append(Vector2(rng.randf_range(0.0, 2400.0), rng.randf_range(0.0, 1.0)))

func _process(_delta: float) -> void:
	queue_redraw()

func _draw() -> void:
	var view := get_viewport().get_visible_rect().size
	var cam_x := -get_viewport().get_canvas_transform().origin.x
	var shift := fposmod(cam_x * parallax, 2400.0)
	var w := view.x + 400.0
	draw_polygon(PackedVector2Array([Vector2(-200, 0), Vector2(w, 0), Vector2(w, view.y), Vector2(-200, view.y)]),
		PackedColorArray([sky_top, sky_top, sky_bottom, sky_bottom]))
	match style:
		"stars":
			for p in _points:
				var x := fposmod(p.x - shift * 0.5, 2400.0) - 200.0
				if x < w:
					draw_circle(Vector2(x, p.y * view.y * 0.8), 1.0 + fmod(p.x, 2.0), detail_color)
		"city":
			for i in range(40):
				var p: Vector2 = _points[i]
				var x := fposmod(p.x - shift, 2400.0) - 200.0
				var h := 80.0 + p.y * 260.0
				draw_rect(Rect2(x, view.y - h, 70.0, h), far_color)
				draw_rect(Rect2(x + 12.0, view.y - h + 16.0, 8.0, 8.0), detail_color)
		_:
			var amp := 60.0 if style == "hills" else (35.0 if style == "dunes" else 18.0)
			var base := view.y * (0.62 if style != "waves" else 0.7)
			var pts := PackedVector2Array()
			var x2 := -200.0
			while x2 <= w:
				var k := (x2 + shift) / 240.0
				pts.append(Vector2(x2, base - sin(k) * amp - sin(k * 2.3 + 1.0) * amp * 0.35))
				x2 += 24.0
			pts.append(Vector2(w, view.y))
			pts.append(Vector2(-200, view.y))
			draw_colored_polygon(pts, far_color)

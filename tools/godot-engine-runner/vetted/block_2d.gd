# SINA vetted template: solid 2D block (platform, ground, wall, crate) drawn in code.
#
# Attach to a StaticBody2D whose CollisionShape2D has the same size, centred on
# the body. No textures are needed: the block draws itself with the theme colours.
# The autopilot and the shooter navigation read rect() from the "solid" group.
extends Node2D

@export var size: Vector2 = Vector2(128, 32)
@export var color: Color = Color(0.3, 0.4, 0.6)
@export var accent: Color = Color(1, 1, 1, 0.35)
@export var style: String = "platform" # platform, wall, crate

var _top: Texture2D = null
var _fill: Texture2D = null

func _ready() -> void:
	add_to_group("solid")
	match style:
		"platform":
			_top = _media_texture("tile_top")
			_fill = _media_texture("tile_fill")
		"crate":
			_fill = _media_texture("crate")
		_:
			_fill = _media_texture("wall")
	if _fill != null:
		texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
	queue_redraw()

## World-space rectangle of the block (position is its centre).
func rect() -> Rect2:
	return Rect2(global_position - size / 2.0, size)

func _draw() -> void:
	var r := Rect2(-size / 2.0, size)
	if _fill != null:
		# Pixel-art tiles: a crate is one stretched tile, platforms and walls repeat theirs.
		if style == "crate":
			draw_texture_rect(_fill, r, false)
			return
		var top_h := 0.0
		if _top != null:
			top_h = minf(float(_top.get_height()), size.y)
			draw_texture_rect(_top, Rect2(r.position, Vector2(size.x, top_h)), true)
		if size.y > top_h:
			draw_texture_rect(_fill, Rect2(r.position + Vector2(0, top_h), Vector2(size.x, size.y - top_h)), true)
		return
	draw_rect(r, color)
	match style:
		"platform":
			var lip := minf(12.0, size.y * 0.4)
			draw_rect(Rect2(r.position, Vector2(size.x, lip)), accent)
			var shade := color.darkened(0.25)
			var x := r.position.x + 18.0
			while x < r.end.x - 12.0:
				draw_line(Vector2(x, r.position.y + lip + 10.0), Vector2(x, minf(r.end.y, r.position.y + lip + 60.0)), shade, 2.0)
				x += 36.0
		"crate":
			draw_rect(r.grow(-4.0), accent, false, 3.0)
			draw_line(r.position + Vector2(4, 4), r.end - Vector2(4, 4), accent, 3.0)
		_:
			draw_rect(r.grow(-3.0), accent, false, 2.0)

## Sprite from the procedural media layer (sina_media.gd), or null: then the shapes below are drawn.
func _media_texture(sprite: String) -> Texture2D:
	var media := get_tree().get_first_node_in_group("sina_media")
	if media == null:
		return null
	return media.call("texture", sprite) as Texture2D

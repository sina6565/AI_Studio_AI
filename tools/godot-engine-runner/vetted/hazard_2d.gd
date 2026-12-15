# SINA vetted template: 2D hazard (spikes or a blocking obstacle). Touching it
# costs a life; the game manager decides what happens next.
extends Area2D

@export var size: Vector2 = Vector2(48, 32)
@export var color: Color = Color(0.9, 0.2, 0.3)
@export var style: String = "spikes" # spikes, block

var _sprite: Texture2D = null

func _ready() -> void:
	add_to_group("hazard")
	body_entered.connect(_on_body_entered)
	_sprite = _media_texture("spikes") if style == "spikes" else _media_texture("crate")
	if _sprite != null:
		texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	queue_redraw()

## World-space rectangle of the drawn hazard (position is its centre).
func rect() -> Rect2:
	return Rect2(global_position - size / 2.0, size)

func _on_body_entered(body: Node) -> void:
	if body.is_in_group("player"):
		get_tree().call_group("game_manager", "on_hazard", self)

func _draw() -> void:
	var r := Rect2(-size / 2.0, size)
	if _sprite != null:
		if style == "block":
			draw_texture_rect(_sprite, r, false, Color(1, 0.75, 0.75))
			return
		var n := maxi(1, int(round(size.x / 16.0)))
		var tw := size.x / n
		for i in range(n):
			draw_texture_rect(_sprite, Rect2(Vector2(r.position.x + i * tw, r.position.y), Vector2(tw, size.y)), false)
		return
	if style == "block":
		draw_rect(r, color)
		draw_rect(r.grow(-4.0), color.lightened(0.3), false, 3.0)
		return
	var teeth := maxi(1, int(round(size.x / 16.0)))
	var w := size.x / teeth
	for i in range(teeth):
		var x0 := r.position.x + i * w
		draw_colored_polygon(PackedVector2Array([Vector2(x0, r.end.y), Vector2(x0 + w / 2.0, r.position.y), Vector2(x0 + w, r.end.y)]), color)

## Sprite from the procedural media layer (sina_media.gd), or null: then the shapes below are drawn.
func _media_texture(sprite: String) -> Texture2D:
	var media := get_tree().get_first_node_in_group("sina_media")
	if media == null:
		return null
	return media.call("texture", sprite) as Texture2D

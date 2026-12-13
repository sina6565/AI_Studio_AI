# SINA vetted template: 2D hazard (spikes or a blocking obstacle). Touching it
# costs a life; the game manager decides what happens next.
extends Area2D

@export var size: Vector2 = Vector2(48, 32)
@export var color: Color = Color(0.9, 0.2, 0.3)
@export var style: String = "spikes" # spikes, block

func _ready() -> void:
	add_to_group("hazard")
	body_entered.connect(_on_body_entered)
	queue_redraw()

## World-space rectangle of the drawn hazard (position is its centre).
func rect() -> Rect2:
	return Rect2(global_position - size / 2.0, size)

func _on_body_entered(body: Node) -> void:
	if body.is_in_group("player"):
		get_tree().call_group("game_manager", "on_hazard", self)

func _draw() -> void:
	var r := Rect2(-size / 2.0, size)
	if style == "block":
		draw_rect(r, color)
		draw_rect(r.grow(-4.0), color.lightened(0.3), false, 3.0)
		return
	var teeth := maxi(1, int(round(size.x / 16.0)))
	var w := size.x / teeth
	for i in range(teeth):
		var x0 := r.position.x + i * w
		draw_colored_polygon(PackedVector2Array([Vector2(x0, r.end.y), Vector2(x0 + w / 2.0, r.position.y), Vector2(x0 + w, r.end.y)]), color)

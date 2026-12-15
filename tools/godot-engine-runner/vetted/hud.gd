# SINA vetted template: HUD layer for every genre.
#
# Loads the bundled Vazirmatn font (OFL-1.1, res://fonts/) so Persian and
# English text is shaped by Godot's text server (HarfBuzz + ICU BiDi), applies
# it to every Label and Button below this layer, sets right-to-left direction
# for Persian games, and formats numbers with Persian digits when asked.
extends CanvasLayer

@export var rtl: bool = false
@export var persian_digits: bool = false

var font: Font = null

func _ready() -> void:
	add_to_group("sina_hud")
	var file := FontFile.new()
	if FileAccess.file_exists("res://fonts/Vazirmatn-Bold.ttf") and file.load_dynamic_font("res://fonts/Vazirmatn-Bold.ttf") == OK:
		# SINA's low-memory web pack ships the raw .ttf.
		font = file
	elif ResourceLoader.exists("res://fonts/Vazirmatn-Bold.ttf"):
		# Projects exported with the editor exporter import the font as a resource.
		font = ResourceLoader.load("res://fonts/Vazirmatn-Bold.ttf") as Font
	_apply(self)
	print("SINA_HUD_READY font=%s rtl=%s" % [font != null, rtl])

func _apply(node: Node) -> void:
	for child in node.get_children():
		if child is Label:
			var label := child as Label
			if font != null:
				label.add_theme_font_override("font", font)
			if rtl:
				label.text_direction = Control.TEXT_DIRECTION_RTL
		elif child is Button:
			var button := child as Button
			if font != null:
				button.add_theme_font_override("font", font)
			if rtl:
				button.text_direction = Control.TEXT_DIRECTION_RTL
		_apply(child)

## Number as text, with Persian digits (U+06F0..U+06F9) for Persian games.
func num(value: int) -> String:
	var text := str(value)
	if not persian_digits:
		return text
	var out := ""
	for ch in text:
		var code := ch.unicode_at(0)
		if code >= 48 and code <= 57:
			out += char(0x06F0 + code - 48)
		else:
			out += ch
	return out

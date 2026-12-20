# SINA vetted template: "pro" 3D feedback - particles, camera shake and CC0 sound effects.
#
# Joins the "sina_media" group, so the genre's vetted scripts reach it with the
# calls they already make (get_tree().call_group("sina_media", "play", "pickup")).
# For each event it bursts CPU particles at the hero (CPUParticles3D draws on
# every renderer, including the web's Compatibility renderer), shakes the
# camera through its h/v offsets (the follow camera keeps steering), and plays
# a Kenney CC0 sound that engine.asset3d_place copied to res://assets3d/ (fixed
# names, literal paths). It joins the group in _ready, after the procedural
# Media node, so get_first_node_in_group("sina_media") still finds Media.
# With the dummy audio driver (headless self-test) nothing is played and each
# event is printed once as "SINA_PRO3D_FX <event>".
extends Node

@export var hero_path: NodePath
@export var camera_path: NodePath
@export var accent: Color = Color(1.0, 0.85, 0.3)
@export var dust: Color = Color(0.8, 0.75, 0.65)
@export var sfx_enabled: bool = true
@export var sfx_volume: float = 0.8
@export var shake_strength: float = 1.0

var _hero: Node3D
var _camera: Camera3D
var _shake := 0.0
var _t := 0.0
var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _next := 0
var _silent := false
var _muted := false
var _reported: Dictionary = {}
var _was_grounded := true

func _ready() -> void:
	add_to_group("sina_media")
	_hero = get_node_or_null(hero_path) as Node3D
	_camera = get_node_or_null(camera_path) as Camera3D
	_silent = AudioServer.get_driver_name() == "Dummy"
	if sfx_enabled and not _silent:
		for i in range(4):
			var p := AudioStreamPlayer.new()
			p.volume_db = linear_to_db(clampf(sfx_volume, 0.01, 1.0))
			add_child(p)
			_players.append(p)
	print("SINA_PRO3D_FX_READY sfx=%s" % sfx_enabled)

func _exit_tree() -> void:
	for p in _players:
		p.stop()
		p.stream = null
	_streams.clear()

## Same interface as sina_media.gd (sprites are not served here).
func texture(_name: String) -> Texture2D:
	return null

func play(sound: String) -> void:
	match sound:
		"pickup":
			_burst(accent, 18, 0.5, 3.5, 0.35)
			_sfx("pickup")
		"jump":
			_burst(dust, 8, 0.15, 1.6, 0.25)
			_sfx("jump")
		"hit", "explosion":
			_burst(dust.darkened(0.3), 26, 0.4, 5.0, 0.6)
			_shake = maxf(_shake, 0.55 * shake_strength)
			_sfx("hit")
		"win":
			_burst(accent, 60, 0.8, 7.0, 1.2)
			_burst(accent.inverted(), 40, 0.8, 6.0, 1.2)
			_sfx("win")
		"lose":
			_shake = maxf(_shake, 0.8 * shake_strength)
			_sfx("lose")
	if _silent and not _reported.has(sound):
		_reported[sound] = true
		print("SINA_PRO3D_FX %s" % sound)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and (event as InputEventKey).keycode == KEY_M:
		_muted = not _muted

func _process(delta: float) -> void:
	_t += delta
	if _hero != null and _hero.has_method("is_on_floor"):
		var grounded: bool = _hero.call("is_on_floor")
		if grounded and not _was_grounded:
			_burst(dust, 10, 0.1, 1.8, 0.3)
			_sfx("land")
		_was_grounded = grounded
	if _camera == null:
		return
	if _shake > 0.001:
		_shake = maxf(0.0, _shake - delta * 1.8)
		var k := _shake * _shake
		_camera.h_offset = sin(_t * 47.0) * 0.35 * k
		_camera.v_offset = cos(_t * 39.0) * 0.28 * k
	elif _camera.h_offset != 0.0 or _camera.v_offset != 0.0:
		_camera.h_offset = 0.0
		_camera.v_offset = 0.0

func _burst(color: Color, amount: int, up: float, speed: float, life: float) -> void:
	if _hero == null or not _hero.is_inside_tree():
		return
	var p := CPUParticles3D.new()
	p.one_shot = true
	p.emitting = false
	p.amount = amount
	p.lifetime = life
	p.explosiveness = 0.95
	p.direction = Vector3(0, 1, 0)
	p.spread = 70.0
	p.initial_velocity_min = speed * 0.5
	p.initial_velocity_max = speed
	p.gravity = Vector3(0, -9.0, 0)
	p.scale_amount_min = 0.06
	p.scale_amount_max = 0.14
	var mesh := SphereMesh.new()
	mesh.radius = 0.5
	mesh.height = 1.0
	mesh.radial_segments = 6
	mesh.rings = 3
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.emission_enabled = true
	mat.emission = color
	mat.emission_energy_multiplier = 2.0
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mesh.material = mat
	p.mesh = mesh
	var host := _hero.get_parent()
	if host == null:
		return
	host.add_child(p)
	p.global_position = _hero.global_position + Vector3(0, up, 0)
	p.emitting = true
	p.finished.connect(p.queue_free)

func _sfx(sound: String) -> void:
	if _silent or _muted or not sfx_enabled or _players.is_empty():
		return
	var stream := _stream(sound)
	if stream == null:
		return
	var player := _players[_next]
	_next = (_next + 1) % _players.size()
	player.stream = stream
	player.play()

func _stream(sound: String) -> AudioStream:
	if _streams.has(sound):
		return _streams[sound]
	var s: AudioStream = null
	match sound:
		"pickup":
			if FileAccess.file_exists("res://assets3d/sfx_pickup.ogg"):
				s = AudioStreamOggVorbis.load_from_file("res://assets3d/sfx_pickup.ogg")
		"jump":
			if FileAccess.file_exists("res://assets3d/sfx_jump.ogg"):
				s = AudioStreamOggVorbis.load_from_file("res://assets3d/sfx_jump.ogg")
		"hit":
			if FileAccess.file_exists("res://assets3d/sfx_hit.ogg"):
				s = AudioStreamOggVorbis.load_from_file("res://assets3d/sfx_hit.ogg")
		"land":
			if FileAccess.file_exists("res://assets3d/sfx_land.ogg"):
				s = AudioStreamOggVorbis.load_from_file("res://assets3d/sfx_land.ogg")
		"win":
			if FileAccess.file_exists("res://assets3d/sfx_win.ogg"):
				s = AudioStreamOggVorbis.load_from_file("res://assets3d/sfx_win.ogg")
		"lose":
			if FileAccess.file_exists("res://assets3d/sfx_lose.ogg"):
				s = AudioStreamOggVorbis.load_from_file("res://assets3d/sfx_lose.ogg")
	_streams[sound] = s
	return s

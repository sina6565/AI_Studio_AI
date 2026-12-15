# SINA vetted template: procedural media player (sound effects, looping music, sprites).
#
# Reads res://media/sina_media.json, written by SINA's own media generator
# (engine.media_generate; every file is original, generated from a seed). The
# low-memory web pack ships the raw .wav / .png files, which are decoded at
# runtime (AudioStreamWAV.load_from_file / Image.load); projects exported with
# the editor exporter import them, and are then loaded as resources instead.
# Every path is a literal (SINA script policy): the files have fixed names.
#
# Other templates never depend on this node. They call
#   get_tree().call_group("sina_media", "play", "jump")
# which does nothing when the game has no media, and ask for sprites with
#   get_tree().get_first_node_in_group("sina_media").call("texture", "player")
# (null when sprites are off: the template then draws its usual shapes).
# Keys: M mutes / unmutes everything, - and = turn the music down / up.
extends Node

@export var music_volume: float = -1.0 # -1 = use the manifest's volume
@export var sfx_volume: float = -1.0

const VOICES := 6

var _manifest: Dictionary = {}
var _loaded := false
var _streams: Dictionary = {}
var _textures: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _next_voice := 0
var _music: AudioStreamPlayer = null
var _muted := false
var _music_level := 0.55
var _sfx_level := 0.8
var _last_play: Dictionary = {}
## With the dummy audio driver (headless self-test, soak and export boot check) nothing is ever mixed,
## so voices started there would outlive quit(). Sounds are still decoded, and each one that would
## have played is reported once as "SINA_MEDIA_SFX <name>" instead, so tests can see the events fire.
var _silent := false
var _reported: Dictionary = {}

func _enter_tree() -> void:
	# Joined before any _ready() runs, so sprites are found by nodes that look in their own _ready().
	add_to_group("sina_media")

func _ready() -> void:
	_silent = AudioServer.get_driver_name() == "Dummy"
	_load_manifest()
	for i in range(VOICES):
		var p := AudioStreamPlayer.new()
		p.name = "Sfx%d" % i
		add_child(p)
		_players.append(p)
	var music_info: Variant = _manifest.get("music")
	if music_info is Dictionary:
		var stream := _audio("music")
		if stream is AudioStreamWAV:
			var wav := stream as AudioStreamWAV
			wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
			wav.loop_begin = 0
			wav.loop_end = int((music_info as Dictionary).get("loopSamples", 0))
		if stream != null:
			_music = AudioStreamPlayer.new()
			_music.name = "Music"
			_music.stream = stream
			add_child(_music)
			_apply_volumes()
			if not _silent:
				_music.play()
	print("SINA_MEDIA_READY sfx=%d music=%s sprites=%d" % [_count("sfx"), _music != null, _count("sprites")])

func _exit_tree() -> void:
	for p in _players:
		p.stop()
		p.stream = null
	if _music != null:
		_music.stop()
		_music.stream = null
	_streams.clear()
	_textures.clear()

func _count(key: String) -> int:
	var v: Variant = _manifest.get(key)
	return (v as Dictionary).size() if v is Dictionary else 0

func _load_manifest() -> void:
	if _loaded:
		return
	_loaded = true
	if not FileAccess.file_exists("res://media/sina_media.json"):
		return
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://media/sina_media.json"))
	if parsed is Dictionary:
		_manifest = parsed
		var vols: Variant = _manifest.get("volumes", {})
		if vols is Dictionary:
			_music_level = clampf(float((vols as Dictionary).get("music", 0.55)), 0.0, 1.0)
			_sfx_level = clampf(float((vols as Dictionary).get("sfx", 0.8)), 0.0, 1.0)
	if music_volume >= 0.0:
		_music_level = clampf(music_volume, 0.0, 1.0)
	if sfx_volume >= 0.0:
		_sfx_level = clampf(sfx_volume, 0.0, 1.0)

func _audio(sound: String) -> AudioStream:
	if not _streams.has(sound):
		_streams[sound] = _open_audio(sound)
	return _streams[sound]

func _open_audio(sound: String) -> AudioStream:
	match sound:
		"jump":
			if ResourceLoader.exists("res://media/sfx/jump.wav"):
				return ResourceLoader.load("res://media/sfx/jump.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/jump.wav")
		"hit":
			if ResourceLoader.exists("res://media/sfx/hit.wav"):
				return ResourceLoader.load("res://media/sfx/hit.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/hit.wav")
		"pickup":
			if ResourceLoader.exists("res://media/sfx/pickup.wav"):
				return ResourceLoader.load("res://media/sfx/pickup.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/pickup.wav")
		"shoot":
			if ResourceLoader.exists("res://media/sfx/shoot.wav"):
				return ResourceLoader.load("res://media/sfx/shoot.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/shoot.wav")
		"explosion":
			if ResourceLoader.exists("res://media/sfx/explosion.wav"):
				return ResourceLoader.load("res://media/sfx/explosion.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/explosion.wav")
		"click":
			if ResourceLoader.exists("res://media/sfx/click.wav"):
				return ResourceLoader.load("res://media/sfx/click.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/click.wav")
		"win":
			if ResourceLoader.exists("res://media/sfx/win.wav"):
				return ResourceLoader.load("res://media/sfx/win.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/win.wav")
		"lose":
			if ResourceLoader.exists("res://media/sfx/lose.wav"):
				return ResourceLoader.load("res://media/sfx/lose.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/sfx/lose.wav")
		"music":
			if ResourceLoader.exists("res://media/music/loop.wav"):
				return ResourceLoader.load("res://media/music/loop.wav") as AudioStream
			return AudioStreamWAV.load_from_file("res://media/music/loop.wav")
	return null

func _has(key: String, item: String) -> bool:
	var v: Variant = _manifest.get(key)
	return v is Dictionary and (v as Dictionary).has(item)

## Play one sound effect by name (jump, hit, pickup, shoot, explosion, click, win, lose).
func play(sound: String) -> void:
	_load_manifest()
	if _muted or _sfx_level <= 0.0 or _players.is_empty() or not _has("sfx", sound):
		return
	# The same sound at most every 40 ms (rapid fire stays readable).
	var now := Time.get_ticks_msec()
	if now - int(_last_play.get(sound, -1000)) < 40:
		return
	_last_play[sound] = now
	var stream := _audio(sound)
	if stream == null:
		return
	if _silent:
		if not _reported.has(sound):
			_reported[sound] = true
			print("SINA_MEDIA_SFX %s" % sound)
		return
	var p := _players[_next_voice]
	_next_voice = (_next_voice + 1) % _players.size()
	p.stream = stream
	p.volume_db = linear_to_db(_sfx_level)
	p.play()

## Sprite texture by name (player, player_top, enemy, pickup, tile_top, tile_fill, wall, crate, spikes) or null.
func texture(sprite: String) -> Texture2D:
	_load_manifest()
	if not _has("sprites", sprite):
		return null
	if not _textures.has(sprite):
		_textures[sprite] = _open_texture(sprite)
	return _textures[sprite]

func _open_texture(sprite: String) -> Texture2D:
	var img := Image.new()
	var err := ERR_FILE_NOT_FOUND
	match sprite:
		"player":
			if ResourceLoader.exists("res://media/sprites/player.png"):
				return ResourceLoader.load("res://media/sprites/player.png") as Texture2D
			err = img.load("res://media/sprites/player.png")
		"player_top":
			if ResourceLoader.exists("res://media/sprites/player_top.png"):
				return ResourceLoader.load("res://media/sprites/player_top.png") as Texture2D
			err = img.load("res://media/sprites/player_top.png")
		"enemy":
			if ResourceLoader.exists("res://media/sprites/enemy.png"):
				return ResourceLoader.load("res://media/sprites/enemy.png") as Texture2D
			err = img.load("res://media/sprites/enemy.png")
		"pickup":
			if ResourceLoader.exists("res://media/sprites/pickup.png"):
				return ResourceLoader.load("res://media/sprites/pickup.png") as Texture2D
			err = img.load("res://media/sprites/pickup.png")
		"tile_top":
			if ResourceLoader.exists("res://media/sprites/tile_top.png"):
				return ResourceLoader.load("res://media/sprites/tile_top.png") as Texture2D
			err = img.load("res://media/sprites/tile_top.png")
		"tile_fill":
			if ResourceLoader.exists("res://media/sprites/tile_fill.png"):
				return ResourceLoader.load("res://media/sprites/tile_fill.png") as Texture2D
			err = img.load("res://media/sprites/tile_fill.png")
		"wall":
			if ResourceLoader.exists("res://media/sprites/wall.png"):
				return ResourceLoader.load("res://media/sprites/wall.png") as Texture2D
			err = img.load("res://media/sprites/wall.png")
		"crate":
			if ResourceLoader.exists("res://media/sprites/crate.png"):
				return ResourceLoader.load("res://media/sprites/crate.png") as Texture2D
			err = img.load("res://media/sprites/crate.png")
		"spikes":
			if ResourceLoader.exists("res://media/sprites/spikes.png"):
				return ResourceLoader.load("res://media/sprites/spikes.png") as Texture2D
			err = img.load("res://media/sprites/spikes.png")
	if err != OK:
		return null
	return ImageTexture.create_from_image(img)

func set_music_volume(value: float) -> void:
	_music_level = clampf(value, 0.0, 1.0)
	_apply_volumes()

func set_sfx_volume(value: float) -> void:
	_sfx_level = clampf(value, 0.0, 1.0)

func _apply_volumes() -> void:
	if _music != null:
		_music.volume_db = linear_to_db(_music_level) if _music_level > 0.0 else -80.0
		_music.stream_paused = _muted or _music_level <= 0.0

func _unhandled_key_input(event: InputEvent) -> void:
	var key := event as InputEventKey
	if key == null or not key.pressed or key.echo:
		return
	if key.keycode == KEY_M:
		_muted = not _muted
		_apply_volumes()
	elif key.keycode == KEY_MINUS:
		set_music_volume(_music_level - 0.1)
	elif key.keycode == KEY_EQUAL:
		set_music_volume(_music_level + 0.1)

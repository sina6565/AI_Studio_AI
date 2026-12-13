# SINA vetted template: rules, enemies, bullets, HUD and headless self-test for
# topdown_shooter2d.
#
# Enemies and bullets are plain data drawn by this node (no extra scenes, no
# runtime script loading). Enemies follow a breadth-first flow field over a
# grid of the arena, so they walk around obstacles. Waves get larger; clearing
# the last wave wins, losing all health loses.
#
# Headless self-test ("-- --sina-autotest"): the player stands still and the
# autopilot fires at the nearest enemy in line of sight with the real weapon.
# SINA_AUTOTEST_PASS is printed when every wave is cleared; SINA_AUTOTEST_FAIL
# when the player dies or the frame budget runs out first.
extends Node2D

@export var player_path: NodePath
@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var spawns_path: NodePath
@export var arena_pos: Vector2 = Vector2(20, 84)
@export var arena_size: Vector2 = Vector2(1240, 616)
@export var cell: float = 20.0
@export var waves: int = 3
@export var first_wave: int = 4
@export var wave_growth: int = 2
@export var spawn_interval: float = 0.8
@export var enemy_speed: float = 100.0
@export var enemy_hp: int = 2
@export var enemy_radius: float = 16.0
@export var enemy_color: Color = Color(1, 0.3, 0.4)
@export var bullet_color: Color = Color(1, 0.95, 0.5)
@export var player_health: int = 6
@export var fire_interval: float = 0.2
@export var bullet_speed: float = 720.0
@export var win_text: String = "You win!"
@export var lose_text: String = "Game over"
@export var score_word: String = "Score"
@export var wave_word: String = "Wave"
@export var health_word: String = "Health"
@export var restart_hint: String = "Press Enter or tap to play again"

var _enemy_sprite: Texture2D = null
var _enemy_sprite_checked := false
var score := 0
var kills := 0
var health := 0
var wave := 0
var finished := false
var _player: CharacterBody2D
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _spawns: Array[Vector2] = []
var _solids: Array[Rect2] = []
var _enemies: Array[Dictionary] = []
var _bullets: Array[Dictionary] = []
var _cols := 0
var _rows := 0
var _blocked := PackedByteArray()
var _dist := PackedInt32Array()
var _flow_timer := 0.0
var _spawn_timer := 0.0
var _to_spawn := 0
var _spawn_index := 0
var _pause := 0.0
var _fire_timer := 0.0
var _aim := Vector2.RIGHT
var _mouse_aim := 0.0
var _mouse_fire := false
var _autotest := false
var _frames := 0
var _end_time := 0.0

func _ready() -> void:
	add_to_group("game_manager")
	if not InputMap.has_action("sina_fire"):
		InputMap.add_action("sina_fire")
	_player = get_node_or_null(player_path) as CharacterBody2D
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	var spawn_root := get_node_or_null(spawns_path)
	if spawn_root != null:
		for child in spawn_root.get_children():
			if child is Node2D:
				_spawns.append((child as Node2D).global_position)
	for node in get_tree().get_nodes_in_group("solid"):
		var r: Rect2 = node.call("rect")
		_solids.append(r)
	health = player_health
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	if _autotest and _player != null:
		_player.set("ai_active", true)
	_build_grid()
	_flow_field()
	_start_wave(0)
	if _message != null:
		_message.text = ""
	_update_hud()
	print("SINA_GAME_READY genre=topdown_shooter2d waves=%d spawns=%d" % [waves, _spawns.size()])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

# ---------- grid / flow field ----------

func _build_grid() -> void:
	_cols = int(ceil(arena_size.x / cell))
	_rows = int(ceil(arena_size.y / cell))
	_blocked.resize(_cols * _rows)
	_dist.resize(_cols * _rows)
	for gy in range(_rows):
		for gx in range(_cols):
			var c := _cell_center(gx, gy)
			var blocked := 0
			for r in _solids:
				if r.grow(enemy_radius).has_point(c):
					blocked = 1
					break
			_blocked[gy * _cols + gx] = blocked

func _cell_center(gx: int, gy: int) -> Vector2:
	return arena_pos + Vector2((gx + 0.5) * cell, (gy + 0.5) * cell)

func _cell_of(p: Vector2) -> Vector2i:
	var q := (p - arena_pos) / cell
	return Vector2i(clampi(int(floor(q.x)), 0, _cols - 1), clampi(int(floor(q.y)), 0, _rows - 1))

func _flow_field() -> void:
	for i in range(_dist.size()):
		_dist[i] = -1
	if _player == null:
		return
	var start := _cell_of(_player.global_position)
	var queue: Array[Vector2i] = [start]
	_dist[start.y * _cols + start.x] = 0
	var head := 0
	while head < queue.size():
		var cur: Vector2i = queue[head]
		head += 1
		var d := _dist[cur.y * _cols + cur.x]
		for off in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var nb: Vector2i = cur + off
			if nb.x < 0 or nb.y < 0 or nb.x >= _cols or nb.y >= _rows:
				continue
			var k := nb.y * _cols + nb.x
			if _blocked[k] == 1 or _dist[k] != -1:
				continue
			_dist[k] = d + 1
			queue.append(nb)

# ---------- geometry ----------

func _segment_hits(a: Vector2, b: Vector2, r: Rect2) -> bool:
	var d := b - a
	var t0 := 0.0
	var t1 := 1.0
	var p := [-d.x, d.x, -d.y, d.y]
	var q := [a.x - r.position.x, r.end.x - a.x, a.y - r.position.y, r.end.y - a.y]
	for i in range(4):
		var pi_: float = p[i]
		var qi: float = q[i]
		if absf(pi_) < 0.000001:
			if qi < 0.0:
				return false
		else:
			var t := qi / pi_
			if pi_ < 0.0:
				t0 = maxf(t0, t)
			else:
				t1 = minf(t1, t)
			if t0 > t1:
				return false
	return true

func _clear_line(a: Vector2, b: Vector2, grow: float) -> bool:
	for r in _solids:
		if _segment_hits(a, b, r.grow(grow)):
			return false
	return true

func _inside_solid(p: Vector2) -> bool:
	for r in _solids:
		if r.has_point(p):
			return true
	return false

# ---------- waves ----------

func _start_wave(index: int) -> void:
	wave = index
	_to_spawn = first_wave + wave_growth * index
	_spawn_timer = 0.3
	print("SINA_WAVE %d enemies=%d" % [index + 1, _to_spawn])

func _spawn_enemy() -> void:
	if _spawns.is_empty():
		return
	var p: Vector2 = _spawns[_spawn_index % _spawns.size()]
	_spawn_index += 1
	_enemies.append({"pos": p, "hp": enemy_hp, "hit": 0.0})

# ---------- frame ----------

func _physics_process(delta: float) -> void:
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _player == null:
		return
	_frames += 1
	if _autotest and _frames > 3500:
		_autotest_fail("frame budget used up at wave %d" % (wave + 1))
		return
	_flow_timer -= delta
	if _flow_timer <= 0.0:
		_flow_timer = 0.25
		_flow_field()
	if _pause > 0.0:
		_pause -= delta
		if _pause <= 0.0:
			_start_wave(wave + 1)
	elif _to_spawn > 0:
		_spawn_timer -= delta
		if _spawn_timer <= 0.0:
			_spawn_timer = spawn_interval
			_to_spawn -= 1
			_spawn_enemy()
	_move_enemies(delta)
	_weapon(delta)
	_move_bullets(delta)
	if _to_spawn == 0 and _enemies.is_empty() and _pause <= 0.0:
		if wave + 1 >= waves:
			_finish(true)
			return
		_pause = 1.5
	_update_hud()
	queue_redraw()

func _move_enemies(delta: float) -> void:
	var pp := _player.global_position
	var pr := float(_player.get("radius"))
	for e in _enemies:
		var pos: Vector2 = e["pos"]
		e["hit"] = maxf(0.0, float(e["hit"]) - delta)
		var target := pp
		if not _clear_line(pos, pp, enemy_radius - 2.0):
			var c := _cell_of(pos)
			var best := _dist[c.y * _cols + c.x]
			var best_cell := c
			for off in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
				var nb: Vector2i = c + off
				if nb.x < 0 or nb.y < 0 or nb.x >= _cols or nb.y >= _rows:
					continue
				var dv := _dist[nb.y * _cols + nb.x]
				if dv >= 0 and (best < 0 or dv < best):
					best = dv
					best_cell = nb
			target = _cell_center(best_cell.x, best_cell.y)
		var to := target - pos
		if to.length() > 0.5:
			pos += to.normalized() * minf(enemy_speed * delta, to.length())
		e["pos"] = pos
	# Separation and obstacle push-out.
	for i in range(_enemies.size()):
		var a: Vector2 = _enemies[i]["pos"]
		for j in range(i + 1, _enemies.size()):
			var b: Vector2 = _enemies[j]["pos"]
			var gap := a.distance_to(b)
			if gap > 0.01 and gap < enemy_radius * 2.0:
				var push := (a - b).normalized() * (enemy_radius * 2.0 - gap) * 0.5
				a += push
				_enemies[j]["pos"] = b - push
		for r in _solids:
			var g := r.grow(enemy_radius)
			if g.has_point(a):
				var dl := a.x - g.position.x
				var dr := g.end.x - a.x
				var dt := a.y - g.position.y
				var db := g.end.y - a.y
				var m := minf(minf(dl, dr), minf(dt, db))
				if m == dl:
					a.x = g.position.x
				elif m == dr:
					a.x = g.end.x
				elif m == dt:
					a.y = g.position.y
				else:
					a.y = g.end.y
		a.x = clampf(a.x, arena_pos.x + enemy_radius, arena_pos.x + arena_size.x - enemy_radius)
		a.y = clampf(a.y, arena_pos.y + enemy_radius, arena_pos.y + arena_size.y - enemy_radius)
		_enemies[i]["pos"] = a
		if a.distance_to(pp) < enemy_radius + pr and float(_player.get("blink")) <= 0.0:
			health -= 1
			get_tree().call_group("sina_media", "play", "hit")
			_player.set("blink", 0.8)
			_enemies[i]["pos"] = a + (a - pp).normalized() * 40.0
			if health <= 0:
				health = 0
				_finish(false)
				return

func _nearest_target() -> Vector2:
	var pp := _player.global_position
	var best := Vector2.INF
	var best_d := INF
	for e in _enemies:
		var pos: Vector2 = e["pos"]
		var d := pos.distance_squared_to(pp)
		if d < best_d and _clear_line(pp, pos, 2.0):
			best_d = d
			best = pos
	return best

func _weapon(delta: float) -> void:
	_fire_timer -= delta
	_mouse_aim = maxf(0.0, _mouse_aim - delta)
	var pp := _player.global_position
	var target := _nearest_target()
	var firing := _autotest
	if not _autotest:
		firing = Input.is_action_pressed("sina_fire") or Input.is_key_pressed(KEY_SPACE) or Input.is_key_pressed(KEY_J) or _mouse_fire
	if _mouse_aim > 0.0 and not _autotest:
		var m := get_global_mouse_position() - pp
		if m.length() > 4.0:
			_aim = m.normalized()
	elif target != Vector2.INF:
		_aim = (target - pp).normalized()
	_player.set("aim", _aim)
	if _autotest and target == Vector2.INF:
		firing = false
	if firing and _fire_timer <= 0.0:
		_fire_timer = fire_interval
		get_tree().call_group("sina_media", "play", "shoot")
		var r := float(_player.get("radius"))
		_bullets.append({"pos": pp + _aim * (r + 6.0), "vel": _aim * bullet_speed, "life": 1.6})

func _move_bullets(delta: float) -> void:
	var keep: Array[Dictionary] = []
	for b in _bullets:
		var pos: Vector2 = b["pos"]
		var vel: Vector2 = b["vel"]
		pos += vel * delta
		var life := float(b["life"]) - delta
		var alive := life > 0.0 and Rect2(arena_pos, arena_size).has_point(pos) and not _inside_solid(pos)
		if alive:
			for e in _enemies:
				var ep: Vector2 = e["pos"]
				if ep.distance_to(pos) < enemy_radius + 5.0:
					e["hp"] = int(e["hp"]) - 1
					e["hit"] = 0.12
					e["pos"] = ep + vel.normalized() * 8.0
					alive = false
					break
		if alive:
			b["pos"] = pos
			b["life"] = life
			keep.append(b)
	_bullets = keep
	var survivors: Array[Dictionary] = []
	for e in _enemies:
		if int(e["hp"]) > 0:
			survivors.append(e)
		else:
			kills += 1
			get_tree().call_group("sina_media", "play", "explosion")
			score += 10
	_enemies = survivors

func _finish(did_win: bool) -> void:
	finished = true
	_end_time = 0.0
	_player.set("frozen", true)
	if _message != null:
		_message.text = (win_text if did_win else lose_text) + "\n" + restart_hint
	_update_hud()
	if did_win:
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN kills=%d health=%d" % [kills, health])
		if _autotest:
			print("SINA_AUTOTEST_PASS genre=topdown_shooter2d waves=%d kills=%d health=%d frames=%d" % [waves, kills, health, _frames])
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE kills=%d" % kills)
		if _autotest:
			_autotest_fail("player died at wave %d (kills=%d)" % [wave + 1, kills])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL %s" % reason)
	get_tree().quit(0)

func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and event.device != InputEvent.DEVICE_ID_EMULATION:
		_mouse_aim = 2.0
	elif event is InputEventMouseButton and event.device != InputEvent.DEVICE_ID_EMULATION:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_mouse_fire = mb.pressed
			_mouse_aim = 2.0
	if finished and _end_time >= 0.8:
		if (event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed) or event.is_action_pressed("ui_accept"):
			get_tree().reload_current_scene()

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s" % [score_word, _n(score)]
	if _status != null:
		_status.text = "%s  %s / %s    %s  %s" % [wave_word, _n(wave + 1), _n(waves), health_word, _n(health)]

func _draw() -> void:
	if _enemy_sprite == null and not _enemy_sprite_checked:
		_enemy_sprite_checked = true
		_enemy_sprite = _media_texture("enemy")
		if _enemy_sprite != null:
			texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	for e in _enemies:
		var pos: Vector2 = e["pos"]
		if _enemy_sprite != null:
			var s := enemy_radius * 2.5
			var tint := Color(2.2, 2.2, 2.2) if float(e["hit"]) > 0.0 else Color(1, 1, 1)
			draw_texture_rect(_enemy_sprite, Rect2(pos - Vector2(s, s) / 2.0, Vector2(s, s)), false, tint)
			continue
		var c := enemy_color
		if float(e["hit"]) > 0.0:
			c = Color(1, 1, 1)
		draw_circle(pos, enemy_radius, c)
		var look := Vector2.RIGHT
		if _player != null:
			look = (_player.global_position - pos).normalized()
		draw_circle(pos + look * enemy_radius * 0.45 + look.orthogonal() * 5.0, 3.5, Color(0, 0, 0))
		draw_circle(pos + look * enemy_radius * 0.45 - look.orthogonal() * 5.0, 3.5, Color(0, 0, 0))
	for b in _bullets:
		var bp: Vector2 = b["pos"]
		draw_circle(bp, 5.0, bullet_color)

## Sprite from the procedural media layer (sina_media.gd), or null: then the shapes below are drawn.
func _media_texture(sprite: String) -> Texture2D:
	var media := get_tree().get_first_node_in_group("sina_media")
	if media == null:
		return null
	return media.call("texture", sprite) as Texture2D

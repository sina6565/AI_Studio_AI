# SINA vetted template: top-down racing (track, cars, rivals, laps, HUD and
# headless self-test) for the racing2d genre.
#
# The track is a closed centre line generated and checked by SINA's
# TypeScript (smooth, every bend wider than the car's turning circle at top
# speed). The player's car accelerates by itself; steer with ← → / A D or the
# on-screen buttons, brake with ↓ / S. Leaving the asphalt slows the car.
# Three rivals drive the racing line at a fixed share of top speed. Finish the
# laps on the podium (1st-3rd) to win.
#
# Headless self-test ("-- --sina-autotest"): an autopilot steers the real car
# physics toward a point ahead on the centre line. SINA_AUTOTEST_PASS is
# printed when it finishes first without leaving the track.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var camera_path: NodePath
@export var track: String = ""
@export var track_width: float = 230.0
@export var laps: int = 3
@export var rival_speeds: String = "0.86,0.9,0.94"
@export var max_speed: float = 560.0
@export var accel: float = 420.0
@export var steer_rate: float = 2.5
@export var grass_color: Color = Color(0.2, 0.45, 0.25)
@export var road_color: Color = Color(0.22, 0.22, 0.26)
@export var kerb_color: Color = Color(0.9, 0.2, 0.25)
@export var player_color: Color = Color(1, 0.8, 0.2)
@export var rival_color: Color = Color(0.3, 0.6, 1)
@export var lap_word: String = "Lap"
@export var position_word: String = "Position"
@export var go_text: String = "GO!"
@export var start_hint: String = "Tap or press Space to start"
## Gentle steering help when no steering key is held (radians per second toward the track direction).
@export var steer_assist: float = 0.9
@export var win_text: String = "You win!"
@export var lose_text: String = "Game over"
@export var restart_hint: String = "Press Enter or tap to play again"

const COUNTDOWN := 1.6
const CAR := Vector2(54, 30)

var finished := false
var won := false
var place := 1
var _pts: Array[Vector2] = []
var _cum: Array[float] = [] # arc length at each point
var _length := 0.0
var _pos := Vector2.ZERO
var _heading := 0.0
var _speed := 0.0
var _seg := 0 # nearest segment index of the player
var _lap := 0
var _half_seen := false
var _progress := 0.0 # total distance along the line (laps included)
var _rivals: Array[Dictionary] = []
var _countdown := COUNTDOWN
var _waiting := true
var _race_time := 0.0
var _offtrack_frames := 0
var _finished_rivals := 0
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _camera: Camera2D
var _autotest := false
var _frames := 0
var _end_time := 0.0

func _ready() -> void:
	add_to_group("game_manager")
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	_camera = get_node_or_null(camera_path) as Camera2D
	for part in track.split(","):
		var xy := part.split(":")
		if xy.size() == 2:
			_pts.append(Vector2(float(xy[0]), float(xy[1])))
	if _pts.size() < 8:
		for i in range(48):
			var a := TAU * i / 48.0
			_pts.append(Vector2(cos(a) * 650.0, sin(a) * 1050.0))
	_cum.append(0.0)
	for i in range(1, _pts.size() + 1):
		_cum.append(_cum[i - 1] + _pts[i - 1].distance_to(_pts[i % _pts.size()]))
	_length = _cum[_pts.size()]
	laps = clampi(laps, 1, 5)
	# Grid: player in front, rivals staggered behind the start line.
	var dir := (_pts[1] - _pts[0]).normalized()
	var side := dir.orthogonal()
	_pos = _pts[0] - dir * 40.0 + side * 45.0
	_heading = dir.angle()
	var i := 0
	for part in rival_speeds.split(","):
		var f := clampf(float(part), 0.5, 0.99)
		var lane := -45.0 if i % 2 == 0 else 45.0
		_rivals.append({"s": -110.0 - 70.0 * i, "factor": f, "lane": lane, "done": false, "color": rival_color.lerp(Color(1, 1, 1), 0.18 * i)})
		i += 1
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	_waiting = not _autotest
	if _message != null:
		_message.text = start_hint if _waiting else "3"
	if _camera != null:
		_camera.position = _pos
	_update_hud()
	print("SINA_GAME_READY genre=racing2d points=%d length=%d laps=%d rivals=%d" % [_pts.size(), int(_length), laps, _rivals.size()])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

# ---------- track geometry ----------

func _point_at(s: float) -> Vector2:
	var d := fposmod(s, _length)
	var lo := 0
	var hi := _pts.size()
	while hi - lo > 1:
		var mid := (lo + hi) / 2
		if _cum[mid] <= d:
			lo = mid
		else:
			hi = mid
	var a := _pts[lo]
	var b := _pts[(lo + 1) % _pts.size()]
	var t := (d - _cum[lo]) / maxf(0.001, _cum[lo + 1] - _cum[lo])
	return a.lerp(b, t)

func _dir_at(s: float) -> Vector2:
	return (_point_at(s + 8.0) - _point_at(s - 8.0)).normalized()

## Nearest point on the centre line near the last known segment: (distance along line, distance from line).
func _project(p: Vector2) -> Vector2:
	var best_d := INF
	var best_s := 0.0
	var n := _pts.size()
	var start := _seg
	for k in range(-6, 7):
		var i := (start + k + n) % n
		var a := _pts[i]
		var b := _pts[(i + 1) % n]
		var ab := b - a
		var t := clampf((p - a).dot(ab) / maxf(0.001, ab.length_squared()), 0.0, 1.0)
		var q := a + ab * t
		var d := p.distance_to(q)
		if d < best_d:
			best_d = d
			best_s = _cum[i] + ab.length() * t
			_seg = i
	return Vector2(best_s, best_d)

# ---------- frame ----------

func _physics_process(delta: float) -> void:
	_frames += 1
	if finished:
		_end_time += delta
		_follow(delta)
		queue_redraw()
		return
	if _autotest and _frames > 3500:
		_autotest_fail("frame budget used up on lap %d (place %d)" % [_lap + 1, place])
		return
	if _waiting:
		_follow(delta)
		queue_redraw()
		return
	if _countdown > 0.0:
		_countdown -= delta
		if _message != null:
			_message.text = go_text if _countdown <= 0.0 else _n(int(ceil(_countdown / (COUNTDOWN / 3.0))))
		_follow(delta)
		queue_redraw()
		return
	if _message != null and _race_time < 0.8 and _race_time + delta >= 0.8:
		_message.text = ""
	_race_time += delta
	_drive(delta)
	_move_rivals(delta)
	_update_progress()
	_follow(delta)
	_update_hud()
	queue_redraw()

func _drive(delta: float) -> void:
	var steer := 0.0
	var brake := false
	if _autotest:
		var ahead := _point_at(_project(_pos).x + 150.0)
		var want := (ahead - _pos).angle()
		var diff := wrapf(want - _heading, -PI, PI)
		steer = clampf(diff * 3.0, -1.0, 1.0)
	else:
		if Input.is_action_pressed("ui_left") or Input.is_key_pressed(KEY_A):
			steer -= 1.0
		if Input.is_action_pressed("ui_right") or Input.is_key_pressed(KEY_D):
			steer += 1.0
		brake = Input.is_action_pressed("ui_down") or Input.is_key_pressed(KEY_S)
		if steer == 0.0 and steer_assist > 0.0:
			var along := _dir_at(_project(_pos).x + 60.0).angle()
			_heading += clampf(wrapf(along - _heading, -PI, PI), -steer_assist * delta, steer_assist * delta)
	var proj := _project(_pos)
	var off := proj.y > track_width * 0.5
	if off:
		_offtrack_frames += 1
	var top := max_speed * (0.45 if off else 1.0)
	if brake:
		_speed = maxf(0.0, _speed - accel * 2.2 * delta)
	elif _speed < top:
		_speed = minf(top, _speed + accel * delta)
	else:
		_speed = maxf(top, _speed - accel * 1.5 * delta)
	_heading += steer * steer_rate * clampf(_speed / 220.0, 0.0, 1.0) * delta
	_pos += Vector2.RIGHT.rotated(_heading) * _speed * delta
	# Soft wall well outside the asphalt so a car can never leave the world.
	if proj.y > track_width * 1.6:
		var back := _point_at(proj.x)
		_pos = back + (_pos - back).normalized() * track_width * 1.6
		_speed *= 0.6

func _move_rivals(delta: float) -> void:
	var t := _race_time
	for r in _rivals:
		if bool(r["done"]):
			continue
		var wobble := 1.0 + 0.03 * sin(t * 0.7 + float(r["lane"]))
		var v := max_speed * float(r["factor"]) * wobble * clampf(t / 1.2, 0.2, 1.0)
		r["s"] = float(r["s"]) + v * delta
		if float(r["s"]) >= _length * laps:
			r["done"] = true
			_finished_rivals += 1

func _update_progress() -> void:
	var s := _project(_pos).x
	# Lap counting: the line must be crossed forwards after passing the far half.
	if s > _length * 0.4 and s < _length * 0.6:
		_half_seen = true
	var prev := fposmod(_progress, _length)
	if _half_seen and prev > _length * 0.8 and s < _length * 0.2:
		_lap += 1
		get_tree().call_group("sina_media", "play", "pickup")
		_half_seen = false
		print("SINA_RACING_LAP %d time=%.1f offtrack=%d speed=%d" % [_lap, _race_time, _offtrack_frames, int(_speed)])
	# Before the first crossing the car sits just behind the line (s near the end of the loop).
	var base := _lap * _length
	if _lap == 0 and not _half_seen and s > _length * 0.8:
		base = -_length
	_progress = base + s
	place = 1
	for r in _rivals:
		if float(r["s"]) > _progress:
			place += 1
	if _lap >= laps:
		_finish()

func _follow(delta: float) -> void:
	if _camera == null:
		return
	var target := _pos + Vector2.RIGHT.rotated(_heading) * minf(_speed, max_speed) * 0.35
	_camera.position = _camera.position.lerp(target, clampf(delta * 5.0, 0.0, 1.0))

func _finish() -> void:
	finished = true
	won = place <= 3
	_end_time = 0.0
	var place_text := "#%s" % _n(place)
	if _message != null:
		_message.text = "%s  %s\n%s" % [win_text if won else lose_text, place_text, restart_hint]
	_update_hud()
	get_tree().call_group("sina_media", "play", "win" if won else "lose")
	print("SINA_GAME_%s place=%d time=%.1f offtrack=%d" % ["WIN" if won else "LOSE", place, _race_time, _offtrack_frames])
	if _autotest:
		if place == 1 and _offtrack_frames <= 20:
			print("SINA_AUTOTEST_PASS genre=racing2d laps=%d place=1 time=%.1f offtrack=%d frames=%d" % [laps, _race_time, _offtrack_frames, _frames])
			get_tree().quit(0)
		else:
			_autotest_fail("finished place %d with %d off-track frames" % [place, _offtrack_frames])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=racing2d %s" % reason)
	get_tree().quit(0)

func _input(event: InputEvent) -> void:
	var tap := (event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed) or (event is InputEventMouseButton and (event as InputEventMouseButton).pressed and event.device != InputEvent.DEVICE_ID_EMULATION)
	var key := event is InputEventKey and (event as InputEventKey).pressed and not (event as InputEventKey).echo
	if _waiting and (tap or key):
		_waiting = false
		if _message != null:
			_message.text = "3"
		return
	if not finished or _end_time < 0.8:
		return
	if tap or event.is_action_pressed("ui_accept"):
		get_tree().reload_current_scene()

func _update_hud() -> void:
	var secs := int(_race_time)
	if _score != null:
		var clock := "%s:%s%s" % [_n(secs / 60), _n(0) if secs % 60 < 10 else "", _n(secs % 60)]
		_score.text = "%s  %s / %s    %s" % [lap_word, _n(mini(_lap + 1, laps)), _n(laps), clock]
	if _status != null:
		_status.text = "%s  %s / %s" % [position_word, _n(place), _n(_rivals.size() + 1)]

# ---------- drawing ----------

func _draw_car(p: Vector2, angle: float, color: Color) -> void:
	draw_set_transform(p, angle, Vector2.ONE)
	draw_rect(Rect2(-CAR / 2.0 + Vector2(3, 4), CAR), Color(0, 0, 0, 0.3))
	draw_rect(Rect2(-CAR / 2.0, CAR), color)
	draw_rect(Rect2(Vector2(CAR.x * 0.05, -CAR.y * 0.36), Vector2(CAR.x * 0.22, CAR.y * 0.72)), color.darkened(0.45))
	draw_rect(Rect2(Vector2(-CAR.x * 0.48, -CAR.y * 0.5), Vector2(CAR.x * 0.12, CAR.y)), color.darkened(0.3))
	draw_rect(Rect2(Vector2(CAR.x * 0.38, -CAR.y * 0.42), Vector2(CAR.x * 0.1, CAR.y * 0.2)), Color(1, 1, 0.8))
	draw_rect(Rect2(Vector2(CAR.x * 0.38, CAR.y * 0.22), Vector2(CAR.x * 0.1, CAR.y * 0.2)), Color(1, 1, 0.8))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _draw() -> void:
	var view := get_viewport_rect().size
	var c := _camera.position if _camera != null else _pos
	draw_rect(Rect2(c - view, view * 2.0), grass_color)
	var loop := PackedVector2Array(_pts)
	loop.append(_pts[0])
	loop.append(_pts[1])
	draw_polyline(loop, kerb_color, track_width + 22.0, true)
	draw_polyline(loop, Color(1, 1, 1), track_width + 8.0, true)
	draw_polyline(loop, road_color, track_width, true)
	# Dashed centre line.
	var s := 0.0
	while s < _length:
		draw_line(_point_at(s), _point_at(s + 30.0), Color(1, 1, 1, 0.5), 4.0)
		s += 70.0
	# Checkered start / finish line.
	var dir := (_pts[1] - _pts[0]).normalized()
	var side := dir.orthogonal()
	var cells := 8
	for k in range(cells):
		for row in range(2):
			var a := _pts[0] + side * (-track_width * 0.5 + track_width * k / float(cells)) + dir * (row * 14.0)
			var col := Color(1, 1, 1) if (k + row) % 2 == 0 else Color(0.05, 0.05, 0.05)
			draw_colored_polygon(PackedVector2Array([a, a + side * track_width / float(cells), a + side * track_width / float(cells) + dir * 14.0, a + dir * 14.0]), col)
	for r in _rivals:
		var rs := float(r["s"])
		var p := _point_at(rs) + _dir_at(rs).orthogonal() * float(r["lane"])
		_draw_car(p, _dir_at(rs).angle(), r["color"])
	_draw_car(_pos, _heading, player_color)

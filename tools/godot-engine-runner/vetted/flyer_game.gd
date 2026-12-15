# SINA vetted template: endless-flyer rules, flyer, gates, HUD and headless
# self-test for the flyer2d genre (tap to flap through gaps).
#
# The flyer falls under gravity; a tap / click / Space / Up / W flaps it up.
# Gates scroll in from the right; fly through each gap to score. Touching a
# gate or the ground costs a life (a short shield follows, then the flyer is
# put back in the next gap); pass every gate to win. The gate gaps come from
# SINA's TypeScript generator (seeded and checked so every climb and drop
# between two gaps is within the flyer's reach).
#
# The playfield is a fixed 720 x 1280 world centred in the viewport, so the
# physics are the same on every screen; taller or wider screens only show
# more sky.
#
# Headless self-test ("-- --sina-autotest"): an autopilot flaps whenever the
# flyer is about to sink below the centre of the next gap. SINA_AUTOTEST_PASS
# is printed only when every gate is passed with no hit.
extends Node2D

@export var hud_path: NodePath
@export var score_label_path: NodePath
@export var status_label_path: NodePath
@export var message_label_path: NodePath
@export var gates: String = "640:300,600:300" # gap centre y : gap height, per gate
@export var gate_spacing: float = 330.0
@export var gate_width: float = 110.0
@export var speed: float = 230.0
@export var gravity: float = 1700.0
@export var flap_velocity: float = -560.0
@export var flyer_radius: float = 24.0
@export var lives: int = 3
@export var flyer_color: Color = Color(1, 0.8, 0.3)
@export var gate_color: Color = Color(0.3, 0.8, 0.4)
@export var ground_color: Color = Color(0.35, 0.25, 0.15)
@export var star_color: Color = Color(1, 0.95, 0.5)
@export var score_word: String = "Score"
@export var lives_word: String = "Lives"
@export var start_hint: String = "Tap or press Space to fly"
@export var win_text: String = "You made it!"
@export var lose_text: String = "Game over"
@export var restart_hint: String = "Press Enter or tap to play again"

const WORLD := Vector2(720, 1280)
const CEILING := 40.0
const GROUND := 1160.0
const FLYER_X := 220.0

var score := 0
var passed := 0
var hits := 0
var finished := false
var won := false
var _gaps: Array[Vector2] = [] # (centre y, height)
var _scroll := 0.0
var _pos := Vector2(FLYER_X, 560)
var _vel := 0.0
var _started := false
var _shield := 0.0
var _flap_anim := 0.0
var _stars: Array[bool] = []
var _offset := Vector2.ZERO
var _hud: Node
var _score: Label
var _status: Label
var _message: Label
var _autotest := false
var _frames := 0
var _end_time := 0.0
var _flap_cooldown := 0.0

func _ready() -> void:
	add_to_group("game_manager")
	_hud = get_node_or_null(hud_path)
	_score = get_node_or_null(score_label_path) as Label
	_status = get_node_or_null(status_label_path) as Label
	_message = get_node_or_null(message_label_path) as Label
	for part in gates.split(","):
		var bits := part.split(":")
		if bits.size() == 2:
			_gaps.append(Vector2(clampf(float(bits[0]), CEILING + 120.0, GROUND - 120.0), clampf(float(bits[1]), 150.0, 420.0)))
	if _gaps.is_empty():
		_gaps.append(Vector2(600, 300))
	for i in range(_gaps.size()):
		_stars.append(i % 3 == 1)
	_pos.y = _gaps[0].x
	_autotest = OS.get_cmdline_user_args().has("--sina-autotest")
	if _autotest:
		_started = true
	if _message != null:
		_message.text = "" if _autotest else start_hint
	_update_hud()
	print("SINA_GAME_READY genre=flyer2d gates=%d spacing=%d speed=%d" % [_gaps.size(), int(gate_spacing), int(speed)])

func _n(value: int) -> String:
	if _hud != null and _hud.has_method("num"):
		return str(_hud.call("num", value))
	return str(value)

func _gate_x(i: int) -> float:
	return WORLD.x + 160.0 + i * gate_spacing - _scroll

func _flap() -> void:
	if finished:
		return
	if not _started:
		_started = true
		if _message != null:
			_message.text = ""
	_vel = flap_velocity
	get_tree().call_group("sina_media", "play", "jump")
	_flap_anim = 0.25

func _next_gate() -> int:
	for i in range(_gaps.size()):
		if _gate_x(i) + gate_width * 0.5 + flyer_radius > FLYER_X:
			return i
	return -1

func _physics_process(delta: float) -> void:
	_frames += 1
	var view := get_viewport_rect().size
	_offset = Vector2(floorf((view.x - WORLD.x) / 2.0), floorf((view.y - WORLD.y) / 2.0))
	if finished:
		_end_time += delta
		queue_redraw()
		return
	if _autotest and _frames > 3550:
		_autotest_fail("frame budget used up (passed=%d of %d)" % [passed, _gaps.size()])
		return
	_flap_anim = maxf(0.0, _flap_anim - delta)
	if not _started:
		_pos.y = _gaps[0].x + sin(_frames * 0.08) * 14.0
		queue_redraw()
		return
	if _autotest:
		_autopilot(delta)
	_scroll += speed * delta
	_vel = minf(_vel + gravity * delta, 900.0)
	_pos.y += _vel * delta
	if _pos.y < CEILING + flyer_radius:
		_pos.y = CEILING + flyer_radius
		_vel = maxf(_vel, 0.0)
	_shield = maxf(0.0, _shield - delta)
	# Score gates as their right edge passes the flyer.
	while passed < _gaps.size() and _gate_x(passed) + gate_width * 0.5 < FLYER_X - flyer_radius:
		passed += 1
		get_tree().call_group("sina_media", "play", "pickup")
		score += 10 + (5 if _stars[passed - 1] else 0)
	if passed >= _gaps.size():
		_finish(true)
		return
	if _shield <= 0.0 and _collides():
		_hit()
	_update_hud()
	queue_redraw()

func _collides() -> bool:
	if _pos.y + flyer_radius >= GROUND:
		return true
	for i in range(maxi(0, passed - 1), mini(_gaps.size(), passed + 3)):
		var gx := _gate_x(i)
		var g := _gaps[i]
		var left := gx - gate_width * 0.5
		var right := gx + gate_width * 0.5
		var r := flyer_radius * 0.85
		if _pos.x + r < left or _pos.x - r > right:
			continue
		if _pos.y - r < g.x - g.y * 0.5 or _pos.y + r > g.x + g.y * 0.5:
			return true
	return false

func _hit() -> void:
	hits += 1
	get_tree().call_group("sina_media", "play", "hit")
	lives -= 1
	var gi := mini(passed, _gaps.size() - 1)
	print("SINA_FLYER_HIT gate=%d y=%d vel=%d gap=%d/%d prev_gap=%d dx=%d" % [passed, int(_pos.y), int(_vel), int(_gaps[gi].x), int(_gaps[gi].y), int(_gaps[maxi(0, gi - 1)].x), int(_gate_x(gi) - FLYER_X)])
	if lives <= 0:
		_finish(false)
		return
	_shield = 1.6
	var i := _next_gate()
	_pos.y = _gaps[maxi(0, i)].x
	_vel = flap_velocity * 0.5

func _autopilot(delta: float) -> void:
	# Hold the flyer just below the centre of the next gap: flap once it has
	# dropped below that line and started falling (one flap rises about
	# flap_velocity^2 / (2 * gravity) pixels, which the gap height allows for).
	_flap_cooldown -= delta
	var i := _next_gate()
	var target := _gaps[maxi(0, i)].x + 35.0
	if _pos.y > target and _vel > -40.0 and _flap_cooldown <= 0.0:
		_flap()
		_flap_cooldown = 0.08

func _finish(did_win: bool) -> void:
	finished = true
	won = did_win
	_end_time = 0.0
	if _message != null:
		_message.text = (win_text if did_win else lose_text) + "\n" + restart_hint
	_update_hud()
	if did_win:
		get_tree().call_group("sina_media", "play", "win")
		print("SINA_GAME_WIN score=%d hits=%d" % [score, hits])
		if _autotest:
			if hits == 0:
				print("SINA_AUTOTEST_PASS genre=flyer2d gates=%d score=%d hits=0 frames=%d" % [passed, score, _frames])
			else:
				print("SINA_AUTOTEST_FAIL genre=flyer2d hits=%d" % hits)
			get_tree().quit(0)
	else:
		get_tree().call_group("sina_media", "play", "lose")
		print("SINA_GAME_LOSE score=%d passed=%d" % [score, passed])
		if _autotest:
			_autotest_fail("out of lives at gate %d of %d" % [passed + 1, _gaps.size()])

func _autotest_fail(reason: String) -> void:
	finished = true
	print("SINA_AUTOTEST_FAIL genre=flyer2d %s" % reason)
	get_tree().quit(0)

func _input(event: InputEvent) -> void:
	var tap := (event is InputEventScreenTouch and (event as InputEventScreenTouch).pressed) or (event is InputEventMouseButton and (event as InputEventMouseButton).pressed and event.device != InputEvent.DEVICE_ID_EMULATION)
	var key := event is InputEventKey and (event as InputEventKey).pressed and not (event as InputEventKey).echo and (event.is_action_pressed("ui_accept") or event.is_action_pressed("ui_up") or (event as InputEventKey).keycode == KEY_W or (event as InputEventKey).keycode == KEY_SPACE)
	if finished:
		if _end_time >= 0.8 and (tap or (event is InputEventKey and event.is_action_pressed("ui_accept"))):
			get_tree().reload_current_scene()
		return
	if _autotest:
		return
	if tap or key:
		_flap()

func _update_hud() -> void:
	if _score != null:
		_score.text = "%s  %s" % [score_word, _n(score)]
	if _status != null:
		_status.text = "%s  %s    %s / %s" % [lives_word, _n(lives), _n(passed), _n(_gaps.size())]

func _draw() -> void:
	var o := _offset
	var view := get_viewport_rect().size
	# Ground strip across the whole screen width.
	draw_rect(Rect2(Vector2(0, o.y + GROUND), Vector2(view.x, view.y - (o.y + GROUND))), ground_color)
	var stripe := fposmod(_scroll, 60.0)
	var sx := -stripe
	while sx < view.x:
		draw_rect(Rect2(Vector2(sx, o.y + GROUND), Vector2(30, 10)), ground_color.lightened(0.2))
		sx += 60.0
	for i in range(maxi(0, passed - 1), mini(_gaps.size(), passed + 4)):
		var gx := o.x + _gate_x(i)
		if gx < -gate_width or gx > view.x + gate_width:
			continue
		var g := _gaps[i]
		var top_end := o.y + g.x - g.y * 0.5
		var bottom_start := o.y + g.x + g.y * 0.5
		var left := gx - gate_width * 0.5
		draw_rect(Rect2(Vector2(left, -10), Vector2(gate_width, top_end + 10)), gate_color)
		draw_rect(Rect2(Vector2(left, bottom_start), Vector2(gate_width, o.y + GROUND - bottom_start)), gate_color)
		draw_rect(Rect2(Vector2(left - 8, top_end - 26), Vector2(gate_width + 16, 26)), gate_color.lightened(0.25))
		draw_rect(Rect2(Vector2(left - 8, bottom_start), Vector2(gate_width + 16, 26)), gate_color.lightened(0.25))
		draw_rect(Rect2(Vector2(left + 10, -10), Vector2(10, top_end + 10 - 26)), Color(1, 1, 1, 0.18))
		draw_rect(Rect2(Vector2(left + 10, bottom_start + 26), Vector2(10, o.y + GROUND - bottom_start - 26)), Color(1, 1, 1, 0.18))
		if _stars[i] and i >= passed:
			_draw_star(Vector2(gx, o.y + g.x), 16.0, star_color)
	# Flyer.
	var p := o + _pos
	var tilt := clampf(_vel / 900.0, -0.5, 0.9)
	var blink := _shield > 0.0 and int(_shield * 10.0) % 2 == 0
	var body := flyer_color if not blink else flyer_color.lightened(0.6)
	draw_circle(p + Vector2(0, 4), flyer_radius, Color(0, 0, 0, 0.25))
	draw_circle(p, flyer_radius, body)
	var wing_y := -10.0 if _flap_anim > 0.12 else 6.0
	draw_colored_polygon(PackedVector2Array([p + Vector2(-14, 0), p + Vector2(4, 0), p + Vector2(-8, wing_y + 8)]), body.darkened(0.25))
	var fwd := Vector2(cos(tilt), sin(tilt))
	draw_circle(p + fwd.rotated(-0.6) * flyer_radius * 0.55, 7.0, Color(1, 1, 1))
	draw_circle(p + fwd.rotated(-0.6) * flyer_radius * 0.62, 3.5, Color(0, 0, 0))
	draw_colored_polygon(PackedVector2Array([p + fwd * (flyer_radius - 2.0) + fwd.orthogonal() * 6.0, p + fwd * (flyer_radius + 14.0), p + fwd * (flyer_radius - 2.0) - fwd.orthogonal() * 6.0]), Color(1, 0.55, 0.2))

func _draw_star(c: Vector2, r: float, col: Color) -> void:
	var pts := PackedVector2Array()
	for i in range(10):
		var a := TAU * i / 10.0 - PI / 2.0
		pts.append(c + Vector2(cos(a), sin(a)) * (r if i % 2 == 0 else r * 0.45))
	draw_colored_polygon(pts, col)

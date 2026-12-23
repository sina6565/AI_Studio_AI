# SINA vetted template: a CC0 3D model from SINA's asset library, loaded at runtime.
#
# engine.asset3d_place copies a catalog model (Kenney CC0 .glb, textures
# embedded) to a fixed slot file under res://assets3d/; this node loads that
# slot with GLTFDocument (no import step, so the low-memory web pack can ship
# the raw .glb), fits it into a box, and - for characters - plays the model's
# own idle / run / jump / fall / crouch / die animations from how its parent
# moves. Game logic never depends on this node: hit tests and pickups stay in
# the genre's vetted scripts, so a missing file only means plain shapes.
# Each slot is parsed once per run and duplicated for every other instance.
extends Node3D

## hero, pickup, obstacle_a, obstacle_b, obstacle_c, prop_a, prop_b, prop_c, prop_d, block
@export var slot: String = "prop_a"
## Box the model is fitted into (metres). A 0 component is ignored.
@export var fit_size: Vector3 = Vector3(1, 1, 1)
## true: scale each axis to fill fit_size exactly; false: keep proportions.
@export var stretch: bool = false
@export var yaw_degrees: float = 0.0
@export var y_offset: float = 0.0
## Characters: pick animations from the parent's motion and turn to face it.
@export var animate: bool = false
@export var face_motion: bool = false
@export var anim_idle: String = "idle"
@export var anim_run: String = "sprint"
@export var anim_walk: String = "walk"
@export var anim_jump: String = "jump"
@export var anim_fall: String = "fall"
@export var anim_crouch: String = "crouch"
@export var anim_die: String = "die"
## Hide these sibling/parent primitives once the model is in (the plain-shape fallback).
@export var hide_path: NodePath

## Parsed models, kept as PackedScene resources for the whole run (scene reloads reuse them; nothing leaks at exit).
static var _templates: Dictionary = {}

var loaded := false
var _model: Node3D
var _anim: AnimationPlayer
var _current := ""
var _last_pos := Vector3.ZERO
var _speed := 0.0
var _vy := 0.0
var _yaw := 0.0

func _ready() -> void:
	var template := _template(slot)
	if template == null:
		return
	_model = template.instantiate() as Node3D
	if _model == null:
		return
	add_child(_model)
	_fit()
	loaded = true
	var hide := get_node_or_null(hide_path)
	if hide is Node3D:
		(hide as Node3D).visible = false
	_anim = _find_anim(_model)
	_last_pos = global_position
	_yaw = deg_to_rad(yaw_degrees)
	rotation.y = _yaw
	if _anim != null:
		_play(anim_idle)
	if slot == "hero":
		print("SINA_PRO3D_MODEL slot=hero anims=%d" % (_anim.get_animation_list().size() if _anim != null else 0))

static func _path_for(name: String) -> String:
	match name:
		"hero":
			return "res://assets3d/hero.glb" if FileAccess.file_exists("res://assets3d/hero.glb") else ""
		"pickup":
			return "res://assets3d/pickup.glb" if FileAccess.file_exists("res://assets3d/pickup.glb") else ""
		"obstacle_a":
			return "res://assets3d/obstacle_a.glb" if FileAccess.file_exists("res://assets3d/obstacle_a.glb") else ""
		"obstacle_b":
			return "res://assets3d/obstacle_b.glb" if FileAccess.file_exists("res://assets3d/obstacle_b.glb") else ""
		"obstacle_c":
			return "res://assets3d/obstacle_c.glb" if FileAccess.file_exists("res://assets3d/obstacle_c.glb") else ""
		"prop_a":
			return "res://assets3d/prop_a.glb" if FileAccess.file_exists("res://assets3d/prop_a.glb") else ""
		"prop_b":
			return "res://assets3d/prop_b.glb" if FileAccess.file_exists("res://assets3d/prop_b.glb") else ""
		"prop_c":
			return "res://assets3d/prop_c.glb" if FileAccess.file_exists("res://assets3d/prop_c.glb") else ""
		"prop_d":
			return "res://assets3d/prop_d.glb" if FileAccess.file_exists("res://assets3d/prop_d.glb") else ""
		"block":
			return "res://assets3d/block.glb" if FileAccess.file_exists("res://assets3d/block.glb") else ""
	return ""

static func _template(name: String) -> PackedScene:
	if _templates.has(name):
		return _templates[name]
	var path := _path_for(name)
	var packed: PackedScene = null
	if path != "":
		var doc := GLTFDocument.new()
		var state := GLTFState.new()
		if doc.append_from_file(path, state) == OK:
			var node := doc.generate_scene(state)
			if node != null:
				packed = PackedScene.new()
				if packed.pack(node) != OK:
					packed = null
				node.free()
	_templates[name] = packed
	return packed

func _fit() -> void:
	var box := _bounds(_model, Transform3D.IDENTITY)
	if box.size.x <= 0.0001 and box.size.y <= 0.0001 and box.size.z <= 0.0001:
		return
	var s := Vector3.ONE
	var ratios: Array[float] = []
	for axis in range(3):
		if fit_size[axis] > 0.0 and box.size[axis] > 0.0001:
			s[axis] = fit_size[axis] / box.size[axis]
			ratios.append(s[axis])
	if not stretch:
		var u: float = ratios.min() if not ratios.is_empty() else 1.0
		s = Vector3(u, u, u)
	_model.scale = s
	var center := box.position + box.size * 0.5
	_model.position = Vector3(-center.x * s.x, -box.position.y * s.y + y_offset, -center.z * s.z)

func _bounds(node: Node, _xf: Transform3D) -> AABB:
	var inv := _model.global_transform.affine_inverse()
	var out := AABB()
	var first := true
	for mi in _model.find_children("*", "MeshInstance3D", true, false):
		var m := mi as MeshInstance3D
		if m.mesh == null:
			continue
		var b: AABB = (inv * m.global_transform) * m.mesh.get_aabb()
		if first:
			out = b
			first = false
		else:
			out = out.merge(b)
	return out

func _find_anim(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_anim(child)
		if found != null:
			return found
	return null

func _play(name: String) -> void:
	if _anim == null or name == "" or name == _current or not _anim.has_animation(name):
		return
	var a := _anim.get_animation(name)
	if a != null and name != anim_die and name != anim_jump:
		a.loop_mode = Animation.LOOP_LINEAR
	_anim.play(name, 0.15)
	_current = name

func _physics_process(delta: float) -> void:
	if not loaded or not (animate or face_motion) or delta <= 0.0:
		return
	var pos := global_position
	var motion := pos - _last_pos
	_last_pos = pos
	var flat := Vector2(motion.x, motion.z)
	_speed = lerpf(_speed, flat.length() / delta, 0.25)
	_vy = motion.y / delta
	if face_motion and flat.length() > 0.002:
		var target := atan2(flat.x, flat.y)
		_yaw = lerp_angle(_yaw, target, clampf(12.0 * delta, 0.0, 1.0))
		rotation.y = _yaw - get_parent_node_3d_yaw()
	if not animate:
		return
	var parent := get_parent()
	if parent != null and parent.get("crashed") == true:
		_play(anim_die)
	elif parent != null and parent.get("sliding") == true:
		_play(anim_crouch)
	elif _vy > 1.0:
		_play(anim_jump)
	elif _vy < -2.5:
		_play(anim_fall)
	elif _speed > 4.5:
		_play(anim_run)
	elif _speed > 0.6:
		_play(anim_walk)
	else:
		_play(anim_idle)

func get_parent_node_3d_yaw() -> float:
	var p := get_parent() as Node3D
	return p.global_rotation.y if p != null else 0.0

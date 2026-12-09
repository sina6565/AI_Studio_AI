# SINA AI STUDIO - engine op interpreter (SINA-authored, MIT-compatible).
#
# Runs as a SceneTree script inside a SINA project workspace:
#   godot --headless --path <ws> --script res://.sina/sina_ops.gd -- --in <ops.json> --out <result.json>
#
# It applies a batch of declarative ops (scene_create, node_add, node_set,
# node_remove, script_attach, tree_get) against .tscn files, saves every
# touched scene once, and writes a per-op result file. It never evaluates
# code from the ops file: values are decoded from a small tagged JSON format.
# The TypeScript side (ToolRegistry + node catalog) validates every op before
# it reaches this file; the checks here are a second line of defence.
extends SceneTree

const RESULT_VERSION := 1
const FORBIDDEN_TYPES := [
	"HTTPRequest", "HTTPClient", "StreamPeerTCP", "TCPServer", "PacketPeerUDP", "UDPServer",
	"WebSocketPeer", "WebSocketMultiplayerPeer", "WebRTCPeerConnection", "WebRTCMultiplayerPeer",
	"WebRTCDataChannel", "ENetMultiplayerPeer", "ENetConnection", "JavaScriptBridge", "EditorPlugin",
]

var _scenes := {}        # res path -> root Node (instantiated, not in tree)
var _dirty := {}         # res path -> true

func _init() -> void:
	var args := _parse_args(OS.get_cmdline_user_args())
	if not args.has("in") or not args.has("out"):
		printerr("SINA_OPS usage: -- --in <ops.json> --out <result.json>")
		quit(2)
		return
	var text := FileAccess.get_file_as_string(args["in"])
	var parsed = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY or not parsed.has("ops"):
		_write_result(args["out"], [], [], "ops file is not a valid SINA ops document")
		quit(3)
		return
	var results := []
	var i := 0
	for op in parsed["ops"]:
		var r := {}
		if typeof(op) != TYPE_DICTIONARY:
			r = {"ok": false, "error": "op is not an object"}
		else:
			r = _apply(op)
		r["i"] = i
		results.append(r)
		i += 1
	var saved := []
	var save_errors := []
	for path in _dirty.keys():
		var root: Node = _scenes[path]
		var packed := PackedScene.new()
		var err := packed.pack(root)
		if err != OK:
			save_errors.append("%s: pack failed (%d)" % [path, err])
			continue
		_ensure_dir(path.get_base_dir())
		err = ResourceSaver.save(packed, path)
		if err != OK:
			save_errors.append("%s: save failed (%d)" % [path, err])
			continue
		saved.append(path)
	for root in _scenes.values():
		if is_instance_valid(root):
			root.free()
	_write_result(args["out"], results, saved, "; ".join(save_errors))
	print("SINA_OPS_DONE ops=%d saved=%d" % [results.size(), saved.size()])
	quit(0 if save_errors.is_empty() else 4)

func _parse_args(raw: PackedStringArray) -> Dictionary:
	var out := {}
	var k := 0
	while k < raw.size():
		var a: String = raw[k]
		if a.begins_with("--") and k + 1 < raw.size():
			out[a.substr(2)] = raw[k + 1]
			k += 2
		else:
			k += 1
	return out

func _write_result(path: String, results: Array, saved: Array, error: String) -> void:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		printerr("SINA_OPS cannot write result file")
		return
	var doc := {"version": RESULT_VERSION, "results": results, "saved": saved}
	if error != "":
		doc["error"] = error
	f.store_string(JSON.stringify(doc))
	f.close()

func _ensure_dir(res_dir: String) -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(res_dir))

func _apply(op: Dictionary) -> Dictionary:
	var kind := str(op.get("op", ""))
	match kind:
		"scene_create":
			return _op_scene_create(op)
		"node_add":
			return _op_node_add(op)
		"node_set":
			return _op_node_set(op)
		"node_remove":
			return _op_node_remove(op)
		"script_attach":
			return _op_script_attach(op)
		"tree_get":
			return _op_tree_get(op)
	return {"ok": false, "error": "unknown op '%s'" % kind}

func _is_safe_res(path: String) -> bool:
	if not path.begins_with("res://"):
		return false
	if path.contains("..") or path.begins_with("res://.sina/") or path.begins_with("res://.godot/") or path.begins_with("res://addons/"):
		return false
	return true

func _new_node(type_name: String) -> Node:
	if FORBIDDEN_TYPES.has(type_name) or not ClassDB.class_exists(type_name) or not ClassDB.can_instantiate(type_name):
		return null
	if not ClassDB.is_parent_class(type_name, "Node"):
		return null
	var obj = ClassDB.instantiate(type_name)
	return obj as Node

func _scene(path: String) -> Node:
	if _scenes.has(path):
		return _scenes[path]
	if not _is_safe_res(path) or not FileAccess.file_exists(path):
		return null
	var packed = ResourceLoader.load(path, "PackedScene", ResourceLoader.CACHE_MODE_IGNORE)
	if packed == null or not (packed is PackedScene):
		return null
	var root: Node = packed.instantiate()
	_scenes[path] = root
	return root

func _find(root: Node, node_path: String) -> Node:
	if node_path == "" or node_path == ".":
		return root
	return root.get_node_or_null(NodePath(node_path))

func _op_scene_create(op: Dictionary) -> Dictionary:
	var path := str(op.get("path", ""))
	if not _is_safe_res(path) or not path.ends_with(".tscn"):
		return {"ok": false, "error": "invalid scene path"}
	if FileAccess.file_exists(path) or _scenes.has(path):
		return {"ok": false, "error": "scene already exists"}
	var root := _new_node(str(op.get("rootType", "")))
	if root == null:
		return {"ok": false, "error": "node type not allowed: %s" % op.get("rootType", "")}
	root.name = str(op.get("rootName", "Root"))
	_scenes[path] = root
	_dirty[path] = true
	return {"ok": true, "nodePath": "."}

func _op_node_add(op: Dictionary) -> Dictionary:
	var path := str(op.get("scene", ""))
	var root := _scene(path)
	if root == null:
		return {"ok": false, "error": "scene not found: %s" % path}
	var parent := _find(root, str(op.get("parent", ".")))
	if parent == null:
		return {"ok": false, "error": "parent not found: %s" % op.get("parent", ".")}
	var node := _new_node(str(op.get("type", "")))
	if node == null:
		return {"ok": false, "error": "node type not allowed: %s" % op.get("type", "")}
	var wanted := str(op.get("name", ""))
	node.name = wanted
	parent.add_child(node)
	if str(node.name) != wanted:
		parent.remove_child(node)
		node.free()
		return {"ok": false, "error": "a sibling named '%s' already exists" % wanted}
	node.owner = root
	var res := _set_props(node, op.get("props", {}))
	_dirty[path] = true
	return {"ok": true, "nodePath": str(root.get_path_to(node)), "applied": res["applied"], "rejected": res["rejected"]}

func _op_node_set(op: Dictionary) -> Dictionary:
	var path := str(op.get("scene", ""))
	var root := _scene(path)
	if root == null:
		return {"ok": false, "error": "scene not found: %s" % path}
	var node := _find(root, str(op.get("node", "")))
	if node == null:
		return {"ok": false, "error": "node not found: %s" % op.get("node", "")}
	var res := _set_props(node, op.get("props", {}))
	_dirty[path] = true
	return {"ok": res["rejected"].is_empty(), "applied": res["applied"], "rejected": res["rejected"]}

func _op_node_remove(op: Dictionary) -> Dictionary:
	var path := str(op.get("scene", ""))
	var root := _scene(path)
	if root == null:
		return {"ok": false, "error": "scene not found: %s" % path}
	var node_path := str(op.get("node", ""))
	if node_path == "" or node_path == ".":
		return {"ok": false, "error": "the scene root cannot be removed"}
	var node := _find(root, node_path)
	if node == null:
		return {"ok": false, "error": "node not found: %s" % node_path}
	var count := _count(node)
	node.get_parent().remove_child(node)
	node.free()
	_dirty[path] = true
	return {"ok": true, "removed": count}

func _count(n: Node) -> int:
	var c := 1
	for ch in n.get_children():
		c += _count(ch)
	return c

func _op_script_attach(op: Dictionary) -> Dictionary:
	var path := str(op.get("scene", ""))
	var root := _scene(path)
	if root == null:
		return {"ok": false, "error": "scene not found: %s" % path}
	var node := _find(root, str(op.get("node", "")))
	if node == null:
		return {"ok": false, "error": "node not found: %s" % op.get("node", "")}
	var script_path := str(op.get("script", ""))
	if not _is_safe_res(script_path) or not script_path.ends_with(".gd") or not FileAccess.file_exists(script_path):
		return {"ok": false, "error": "script not found: %s" % script_path}
	var script = ResourceLoader.load(script_path, "Script", ResourceLoader.CACHE_MODE_IGNORE)
	if script == null:
		return {"ok": false, "error": "script failed to load: %s" % script_path}
	node.set_script(script)
	var res := _set_props(node, op.get("vars", {}), true)
	_dirty[path] = true
	return {"ok": res["rejected"].is_empty(), "nodePath": str(root.get_path_to(node)), "applied": res["applied"], "rejected": res["rejected"]}

func _op_tree_get(op: Dictionary) -> Dictionary:
	var path := str(op.get("scene", ""))
	var root := _scene(path)
	if root == null:
		return {"ok": false, "error": "scene not found: %s" % path}
	var depth := int(op.get("depth", 6))
	return {"ok": true, "tree": _dump(root, root, clampi(depth, 1, 16))}

func _dump(root: Node, n: Node, depth: int) -> Dictionary:
	var d := {"name": str(n.name), "type": n.get_class(), "path": "." if n == root else str(root.get_path_to(n))}
	var s = n.get_script()
	if s != null and s is Script:
		d["script"] = s.resource_path
	var kids := []
	if depth > 1:
		for ch in n.get_children():
			kids.append(_dump(root, ch, depth - 1))
	d["children"] = kids
	return d

# ---------- property decoding ----------

func _set_props(node: Node, props, script_vars_only: bool = false) -> Dictionary:
	var applied := []
	var rejected := []
	if typeof(props) != TYPE_DICTIONARY:
		return {"applied": applied, "rejected": [{"key": "*", "reason": "properties must be an object"}]}
	var known := {}
	for p in node.get_property_list():
		known[p["name"]] = p
	for key in props.keys():
		var k := str(key)
		if not known.has(k):
			rejected.append({"key": k, "reason": "unknown property on %s" % node.get_class()})
			continue
		if script_vars_only and (int(known[k]["usage"]) & PROPERTY_USAGE_SCRIPT_VARIABLE) == 0:
			rejected.append({"key": k, "reason": "not an exported script variable"})
			continue
		var decoded = _decode(props[key])
		if typeof(decoded) == TYPE_DICTIONARY and decoded.has("__error"):
			rejected.append({"key": k, "reason": decoded["__error"]})
			continue
		node.set(k, decoded)
		applied.append(k)
	return {"applied": applied, "rejected": rejected}

func _decode(v):
	if typeof(v) != TYPE_DICTIONARY:
		return v
	var t := str(v.get("$t", ""))
	match t:
		"v2":
			var a: Array = v["v"]
			return Vector2(a[0], a[1])
		"v3":
			var a3: Array = v["v"]
			return Vector3(a3[0], a3[1], a3[2])
		"deg3":
			var d3: Array = v["v"]
			return Vector3(deg_to_rad(d3[0]), deg_to_rad(d3[1]), deg_to_rad(d3[2]))
		"color":
			return Color.html(str(v["v"]))
		"nodepath":
			return NodePath(str(v["v"]))
		"res":
			var p := str(v["v"])
			if not _is_safe_res(p) or not FileAccess.file_exists(p):
				return {"__error": "resource not found: %s" % p}
			return ResourceLoader.load(p)
		"shape":
			return _shape(v)
		"mesh":
			return _mesh(v)
		"material":
			return _material(v)
		"env":
			return _environment(v)
	return {"__error": "unsupported value tag '%s'" % t}

func _vec3(a, fallback: Vector3) -> Vector3:
	if typeof(a) == TYPE_ARRAY and a.size() == 3:
		return Vector3(a[0], a[1], a[2])
	return fallback

func _shape(v: Dictionary):
	match str(v.get("kind", "")):
		"box":
			var s := BoxShape3D.new(); s.size = _vec3(v.get("size"), Vector3.ONE); return s
		"sphere":
			var sp := SphereShape3D.new(); sp.radius = float(v.get("radius", 0.5)); return sp
		"capsule":
			var c := CapsuleShape3D.new(); c.radius = float(v.get("radius", 0.4)); c.height = float(v.get("height", 1.6)); return c
		"cylinder":
			var cy := CylinderShape3D.new(); cy.radius = float(v.get("radius", 0.5)); cy.height = float(v.get("height", 1.0)); return cy
		"rect2d":
			var r := RectangleShape2D.new(); var sz: Array = v.get("size", [32, 32]); r.size = Vector2(sz[0], sz[1]); return r
		"circle2d":
			var ci := CircleShape2D.new(); ci.radius = float(v.get("radius", 16)); return ci
	return {"__error": "unknown shape kind"}

func _mesh(v: Dictionary):
	var m: PrimitiveMesh = null
	match str(v.get("kind", "")):
		"box":
			var b := BoxMesh.new(); b.size = _vec3(v.get("size"), Vector3.ONE); m = b
		"sphere":
			var s := SphereMesh.new(); s.radius = float(v.get("radius", 0.5)); s.height = float(v.get("radius", 0.5)) * 2.0; m = s
		"capsule":
			var c := CapsuleMesh.new(); c.radius = float(v.get("radius", 0.4)); c.height = float(v.get("height", 1.6)); m = c
		"cylinder":
			var cy := CylinderMesh.new(); cy.top_radius = float(v.get("radius", 0.5)); cy.bottom_radius = float(v.get("radius", 0.5)); cy.height = float(v.get("height", 1.0)); m = cy
		"torus":
			var t := TorusMesh.new(); t.inner_radius = float(v.get("inner", 0.25)); t.outer_radius = float(v.get("outer", 0.5)); m = t
		"prism":
			var p := PrismMesh.new(); p.size = _vec3(v.get("size"), Vector3.ONE); m = p
	if m == null:
		return {"__error": "unknown mesh kind"}
	if v.has("material") and typeof(v["material"]) == TYPE_DICTIONARY:
		m.material = _material(v["material"])
	return m

func _material(v: Dictionary) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color.html(str(v.get("color", "#ffffff")))
	if v.has("emission"):
		mat.emission_enabled = true
		mat.emission = Color.html(str(v["emission"]))
		mat.emission_energy_multiplier = float(v.get("emissionEnergy", 1.0))
	mat.metallic = clampf(float(v.get("metallic", 0.0)), 0.0, 1.0)
	mat.roughness = clampf(float(v.get("roughness", 0.8)), 0.0, 1.0)
	return mat

func _environment(v: Dictionary) -> Environment:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color.html(str(v.get("background", "#101826")))
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color.html(str(v.get("ambient", "#8090a0")))
	env.ambient_light_energy = float(v.get("ambientEnergy", 0.6))
	if v.get("fog", false):
		env.fog_enabled = true
		env.fog_light_color = Color.html(str(v.get("fogColor", "#808a99")))
		env.fog_density = float(v.get("fogDensity", 0.01))
	if v.get("glow", false):
		env.glow_enabled = true
	return env

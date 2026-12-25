# Loads GLB files at runtime with Godot's GLTFDocument (what a generated Godot game does with a
# downloaded library asset) and prints each file's animation list.
# godot --headless --script tools/game-library/godot_check_glb.gd -- a.glb b.glb ...
extends SceneTree

func _initialize() -> void:
	var fails := 0
	for p in OS.get_cmdline_user_args():
		var doc := GLTFDocument.new()
		var state := GLTFState.new()
		var err := doc.append_from_file(p, state)
		if err != OK:
			print("FAIL ", p, " err=", err)
			fails += 1
			continue
		var scene := doc.generate_scene(state)
		if scene == null:
			print("FAIL ", p, " no scene")
			fails += 1
			continue
		var anims := PackedStringArray()
		var players := scene.find_children("*", "AnimationPlayer", true, false)
		if players.size() > 0:
			anims = (players[0] as AnimationPlayer).get_animation_list()
		var meshes := scene.find_children("*", "MeshInstance3D", true, false).size()
		print("OK ", p.get_file(), " meshes=", meshes, " anims=", anims.size(), " ", ",".join(anims))
		scene.free()
	print("GLB_CHECK fails=", fails)
	quit(1 if fails > 0 else 0)

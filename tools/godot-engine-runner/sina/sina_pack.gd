# SINA AI STUDIO - low-memory pack builder (SINA-authored).
#
#   godot --headless --path <ws> --script res://.sina/sina_pack.gd -- --out <abs.pck> --list <abs files.txt>
#
# Packs the listed project files (one res:// path per line) into a Godot .pck
# with the runtime PCKPacker, without starting the editor. The editor exporter
# needs ~650 MB RSS; this path stays near ~90 MB, which is what makes web
# exports possible on a 512 MB host. Only text scenes, GDScript sources and
# project.godot are packed; the runtime loads them directly.
extends SceneTree

func _init() -> void:
	var args := OS.get_cmdline_user_args()
	var out := ""
	var list := ""
	var class_cache := ""
	var k := 0
	while k + 1 < args.size():
		if args[k] == "--out":
			out = args[k + 1]
		elif args[k] == "--list":
			list = args[k + 1]
		elif args[k] == "--class-cache":
			class_cache = args[k + 1]
		k += 2
	if out == "" or list == "":
		printerr("SINA_PACK usage: -- --out <file.pck> --list <files.txt>")
		quit(2)
		return
	var packer := PCKPacker.new()
	var err := packer.pck_start(out)
	if err != OK:
		printerr("SINA_PACK pck_start failed: %d" % err)
		quit(3)
		return
	var count := 0
	for line in FileAccess.get_file_as_string(list).split("\n", false):
		var res_path := line.strip_edges()
		if not res_path.begins_with("res://") or res_path.contains("..") or res_path.begins_with("res://.sina/") or res_path.begins_with("res://.godot/"):
			printerr("SINA_PACK refused path: %s" % res_path)
			quit(4)
			return
		err = packer.add_file(res_path, ProjectSettings.globalize_path(res_path))
		if err != OK:
			printerr("SINA_PACK add_file failed: %s (%d)" % [res_path, err])
			quit(5)
			return
		count += 1
	# An (empty) global class cache keeps the runtime from logging
	# "Could not load global script cache" (SINA templates use no class_name).
	if class_cache != "":
		err = packer.add_file("res://.godot/global_script_class_cache.cfg", class_cache)
		if err != OK:
			printerr("SINA_PACK class cache failed (%d)" % err)
			quit(5)
			return
	err = packer.flush()
	if err != OK:
		printerr("SINA_PACK flush failed: %d" % err)
		quit(6)
		return
	print("SINA_PACK_DONE files=%d" % count)
	quit(0)

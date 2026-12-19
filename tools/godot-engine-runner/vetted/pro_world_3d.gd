# SINA vetted template: "pro" 3D look (sky, light, post-processing, PBR ground and walls).
#
# Attached to the scene's WorldEnvironment. At start it builds the Environment
# from SINA's CC0 asset library files that engine.asset3d_place copied into
# res://assets3d/ (fixed file names, so every path here is a literal):
#   sky.jpg                      Poly Haven sky panorama (CC0)
#   ground_*.jpg / wall_*.jpg    ambientCG PBR maps: albedo, normal (OpenGL), roughness (CC0)
# The low-memory web pack ships these raw files; they are decoded here at
# runtime (no import step). Missing files are skipped, so the scene keeps its
# plain colours and the game still runs.
#
# Only effects the web (Compatibility / WebGL 2) renderer draws are used:
# panorama sky + sky ambient light, ACES tonemap, glow, SSAO, depth fog,
# colour adjustments and directional shadows. Quality adapts: phones start on
# the light tier, and any device that renders under 24 fps after 3 s drops to it. SDFGI, VoxelGI, SSR and
# volumetric fog are Forward+ only and are not set.
extends WorldEnvironment

@export var sky_energy: float = 1.0
@export var ambient_energy: float = 0.7
@export var exposure: float = 1.0
@export var glow_intensity: float = 0.55
@export var ssao_enabled: bool = true
@export var fog_density: float = 0.004
@export var fog_color: Color = Color(0.75, 0.82, 0.92)
@export var saturation: float = 1.15
@export var contrast: float = 1.06
@export var sky_rotation_degrees: float = 0.0
@export var background_color: Color = Color(0.4, 0.55, 0.75)
@export var sun_path: NodePath
@export var shadow_distance: float = 60.0
@export var ground_root: NodePath
@export var ground_uv_scale: float = 0.25
@export var ground_tint: Color = Color(1, 1, 1)
@export var wall_root: NodePath
@export var wall_uv_scale: float = 0.5
@export var wall_tint: Color = Color(1, 1, 1)
## auto: phones / tablets (web_android, web_ios, mobile) get the light tier (no SSAO, no MSAA, shorter shadows).
@export var quality: String = "auto"

var sky_loaded := false
var low_tier := false
var _clock := 0.0
var _fps_reported := false
var _tier_checked := false
var ground_count := 0
var wall_count := 0

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	low_tier = quality == "low" or (quality == "auto" and (OS.has_feature("mobile") or OS.has_feature("web_android") or OS.has_feature("web_ios")))
	if low_tier:
		get_viewport().msaa_3d = Viewport.MSAA_DISABLED
	var env := Environment.new()
	var sky_tex := _jpg_texture(0)
	if sky_tex != null:
		var mat := PanoramaSkyMaterial.new()
		mat.panorama = sky_tex
		mat.energy_multiplier = sky_energy
		var sky := Sky.new()
		sky.sky_material = mat
		sky.radiance_size = Sky.RADIANCE_SIZE_64
		env.sky = sky
		env.sky_rotation = Vector3(0.0, deg_to_rad(sky_rotation_degrees), 0.0)
		env.background_mode = Environment.BG_SKY
		env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
		env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
		sky_loaded = true
	else:
		env.background_mode = Environment.BG_COLOR
		env.background_color = background_color
		env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color = background_color.lerp(Color.WHITE, 0.4)
	env.ambient_light_energy = ambient_energy
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = exposure
	env.glow_enabled = glow_intensity > 0.0
	env.glow_intensity = glow_intensity
	env.glow_bloom = 0.05
	env.glow_hdr_threshold = 0.9
	env.ssao_enabled = ssao_enabled and not low_tier
	env.ssao_radius = 1.2
	env.ssao_intensity = 1.6
	if fog_density > 0.0:
		env.fog_enabled = true
		env.fog_light_color = fog_color
		env.fog_density = fog_density
		env.fog_sky_affect = 0.15
		env.fog_sun_scatter = 0.12
	env.adjustment_enabled = true
	env.adjustment_saturation = saturation
	env.adjustment_contrast = contrast
	environment = env

	var sun := get_node_or_null(sun_path) as DirectionalLight3D
	if sun != null:
		sun.shadow_enabled = true
		sun.directional_shadow_max_distance = shadow_distance * (0.6 if low_tier else 1.0)
		sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
		sun.shadow_blur = 1.5
		sun.shadow_bias = 0.05

	var ground := _material(true, ground_uv_scale, ground_tint)
	if ground != null:
		ground_count = _apply(get_node_or_null(ground_root), ground)
	var wall := _material(false, wall_uv_scale, wall_tint)
	if wall != null:
		wall_count = _apply(get_node_or_null(wall_root), wall)
	print("SINA_PRO3D_WORLD sky=%s ground=%d wall=%d ssao=%s tier=%s" % [sky_loaded, ground_count, wall_count, env.ssao_enabled, "low" if low_tier else "high"])

## Adaptive quality: after 3 s a device under 24 fps drops to the light tier; in the browser the
## frame rate is reported once after 8 s (helps judge the effects on real devices and in CI).
func _process(delta: float) -> void:
	if _fps_reported:
		return
	_clock += delta
	if not _tier_checked and _clock >= 3.0:
		_tier_checked = true
		var fps := Engine.get_frames_per_second()
		# Headless runs (dummy audio driver: self-test, soak, export check) draw nothing, so their frame rate means nothing.
		if not low_tier and fps < 24.0 and AudioServer.get_driver_name() != "Dummy":
			_go_low()
			print("SINA_PRO3D_TIER low reason=fps fps=%d" % fps)
	if _clock >= 8.0:
		_fps_reported = true
		if OS.has_feature("web"):
			print("SINA_PRO3D_FPS fps=%d tier=%s" % [Engine.get_frames_per_second(), "low" if low_tier else "high"])

func _go_low() -> void:
	low_tier = true
	get_viewport().msaa_3d = Viewport.MSAA_DISABLED
	if environment != null:
		environment.ssao_enabled = false
	var sun := get_node_or_null(sun_path) as DirectionalLight3D
	if sun != null:
		sun.directional_shadow_max_distance = shadow_distance * 0.6

func _apply(root: Node, mat: Material) -> int:
	if root == null:
		return 0
	var n := 0
	if root is GeometryInstance3D:
		(root as GeometryInstance3D).material_override = mat
		n += 1
	for child in root.get_children():
		n += _apply(child, mat)
	return n

func _material(is_ground: bool, uv_scale: float, tint: Color) -> StandardMaterial3D:
	var albedo := _jpg_texture(1 if is_ground else 4)
	if albedo == null:
		return null
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = albedo
	mat.albedo_color = tint
	var normal := _jpg_texture(2 if is_ground else 5)
	if normal != null:
		mat.normal_enabled = true
		mat.normal_texture = normal
		mat.normal_scale = 1.0
	var rough := _jpg_texture(3 if is_ground else 6)
	if rough != null:
		mat.roughness_texture = rough
		mat.roughness = 1.0
	mat.uv1_triplanar = true
	mat.uv1_world_triplanar = true
	mat.uv1_scale = Vector3(uv_scale, uv_scale, uv_scale)
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return mat

## Fixed slots: 0 sky, 1-3 ground albedo/normal/roughness, 4-6 wall albedo/normal/roughness.
func _jpg_texture(slot: int) -> Texture2D:
	var f = null # a FileAccess, opened read-only from a fixed library slot
	match slot:
		0:
			f = FileAccess.open("res://assets3d/sky.jpg", 1) # 1 = FileAccess.READ (read-only)
		1:
			f = FileAccess.open("res://assets3d/ground_albedo.jpg", 1) # 1 = FileAccess.READ (read-only)
		2:
			f = FileAccess.open("res://assets3d/ground_normal.jpg", 1) # 1 = FileAccess.READ (read-only)
		3:
			f = FileAccess.open("res://assets3d/ground_rough.jpg", 1) # 1 = FileAccess.READ (read-only)
		4:
			f = FileAccess.open("res://assets3d/wall_albedo.jpg", 1) # 1 = FileAccess.READ (read-only)
		5:
			f = FileAccess.open("res://assets3d/wall_normal.jpg", 1) # 1 = FileAccess.READ (read-only)
		6:
			f = FileAccess.open("res://assets3d/wall_rough.jpg", 1) # 1 = FileAccess.READ (read-only)
	if f == null:
		return null
	var bytes: PackedByteArray = f.get_buffer(f.get_length())
	f.close()
	var img := Image.new()
	if img.load_jpg_from_buffer(bytes) != OK:
		return null
	if slot != 0:
		img.generate_mipmaps()
	return ImageTexture.create_from_image(img)

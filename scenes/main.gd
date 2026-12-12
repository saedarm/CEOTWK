extends Node3D
## Milestone 0: walk a generated town at night.
##
## Debug flags go after `--` on the Godot command line:
##   --seed N              town seed (default: random)
##   --shot FILE SECONDS   save a screenshot after SECONDS and quit
##   --pos X,Z,YAW,PITCH   start the player here (degrees for yaw/pitch)
##   --autoplay            the player walks forward on its own (for captures)
##   --viewer SLOT         show one model slot under the night lighting instead of the town
##   --low                 cheaper lighting (no SDFGI/SSIL), for slow machines and the sandbox
##   --noflash             start with the flashlight off

const UFO_GREEN := Color(0.6, 1.0, 0.35)

var args := {}
var town := {}
var player: Player
var handles := {}
var _shadow_timer := 0.0
var _flicker_timer := 0.0
var _saucer: Node3D
var _t := 0.0


func _ready() -> void:
	args = _parse_args(OS.get_cmdline_user_args())
	var low: bool = args.has("low")
	_environment(low)
	if args.has("viewer"):
		_viewer(args.viewer)
	else:
		var seed: int = int(args.get("seed", str(randi() % 100000)))
		town = TownGen.generate(seed)
		print("[Town] %s, seed %d, %d lots" % [town.name, seed, town.lots.size()])
		var world := Node3D.new()
		world.name = "Town"
		add_child(world)
		handles = TownBuild.build(town, world)
		_saucer = _build_saucer(Vector3(town.size.x + 22.0, 34.0, town.size.y * 0.35))
		player = Player.new()
		player.autoplay = args.has("autoplay")
		player.position = town.spawn
		add_child(player)
		player.look(town.spawn_yaw, deg_to_rad(-2.0))
		if args.has("pos"):
			var p: PackedStringArray = args.pos.split(",")
			player.position = Vector3(float(p[0]), 0.2, float(p[1]))
			player.look(deg_to_rad(float(p[2])), deg_to_rad(float(p[3]) if p.size() > 3 else 0.0))
		if args.has("noflash"):
			player.flashlight.visible = false
		_hud()
	if args.has("shot"):
		_shoot(args.shot, float(args.get("shot_secs", "3")))


func _parse_args(list: PackedStringArray) -> Dictionary:
	var a := {}
	var i := 0
	while i < list.size():
		var k := list[i].trim_prefix("--")
		match k:
			"shot":
				a.shot = list[i + 1]
				a.shot_secs = list[i + 2]
				i += 2
			"seed", "pos", "viewer":
				a[k] = list[i + 1]
				i += 1
			_:
				a[k] = true
		i += 1
	return a


# --- night lighting (matches the Blender look-dev, BLENDER_GUIDE appendix C) ---

func _environment(low: bool) -> void:
	var env := Environment.new()
	var sky_mat := PanoramaSkyMaterial.new()
	sky_mat.panorama = load("res://assets/hdri/moonlit_golf_2k.hdr")
	sky_mat.energy_multiplier = 0.09
	var sky := Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.3
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.1
	env.ssao_enabled = true
	env.ssao_radius = 1.2
	env.ssao_intensity = 2.0
	env.ssr_enabled = true
	env.ssr_max_steps = 48
	env.ssil_enabled = not low
	env.sdfgi_enabled = not low
	env.sdfgi_use_occlusion = true
	env.glow_enabled = true
	env.glow_intensity = 0.7
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 0.9
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.04
	env.volumetric_fog_albedo = Color(0.7, 0.78, 0.72)
	env.volumetric_fog_anisotropy = 0.45
	env.volumetric_fog_length = 110.0
	env.volumetric_fog_ambient_inject = 0.12
	env.volumetric_fog_sky_affect = 0.15
	env.fog_enabled = true
	env.fog_light_color = Color(0.035, 0.045, 0.04)
	env.fog_density = 0.006
	env.fog_sky_affect = 0.35
	env.adjustment_enabled = true
	env.adjustment_saturation = 0.9
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var moon := DirectionalLight3D.new()
	moon.light_color = Color(0.55, 0.65, 1.0)
	moon.light_energy = 0.06
	moon.light_volumetric_fog_energy = 0.4
	moon.shadow_enabled = true
	moon.directional_shadow_max_distance = 80.0
	moon.rotation_degrees = Vector3(-38, 200, 0)
	add_child(moon)


# --- the mothership hovering over the woods ----------------------------------

func _build_saucer(at: Vector3) -> Node3D:
	var s := Node3D.new()
	s.name = "Saucer"
	s.position = at
	add_child(s)
	var hull := Mats.flat(Color(0.03, 0.04, 0.035), 0.35, 0.9)
	var disc := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 7.0
	cm.bottom_radius = 9.0
	cm.height = 1.4
	cm.radial_segments = 48
	cm.material = hull
	disc.mesh = cm
	s.add_child(disc)
	var dome := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 3.6
	sm.height = 3.6
	sm.material = hull
	dome.mesh = sm
	dome.position.y = 0.9
	s.add_child(dome)
	var lamp := SphereMesh.new()
	lamp.radius = 0.32
	lamp.height = 0.64
	lamp.material = Mats.glow(UFO_GREEN, 8.0)
	for i in 16:
		var a := TAU * i / 16.0
		var m := MeshInstance3D.new()
		m.mesh = lamp
		m.position = Vector3(cos(a) * 8.4, -0.55, sin(a) * 8.4)
		s.add_child(m)
	var emitter := MeshInstance3D.new()
	var em := CylinderMesh.new()
	em.top_radius = 2.4
	em.bottom_radius = 2.2
	em.height = 0.2
	em.material = Mats.glow(UFO_GREEN, 5.0)
	emitter.mesh = em
	emitter.position.y = -0.75
	s.add_child(emitter)
	var beam := SpotLight3D.new()
	beam.light_color = UFO_GREEN
	beam.light_energy = 14.0
	beam.spot_range = at.y + 6.0
	beam.spot_angle = 14.0
	beam.spot_attenuation = 0.4
	beam.light_volumetric_fog_energy = 5.0
	beam.shadow_enabled = true
	beam.rotation.x = -PI * 0.5
	beam.position.y = -0.9
	s.add_child(beam)
	# Glowing column of fog inside the beam.
	var fv := FogVolume.new()
	fv.shape = RenderingServer.FOG_VOLUME_SHAPE_CONE
	fv.size = Vector3(17, at.y, 17)
	fv.position.y = -at.y * 0.5
	var fm := FogMaterial.new()
	fm.density = 0.35
	fm.albedo = Color(0.75, 1.0, 0.6)
	fm.emission = Color(0.12, 0.22, 0.06)
	fm.height_falloff = 0.0
	fv.material = fm
	s.add_child(fv)
	return s


func _process(dt: float) -> void:
	_t += dt
	if _saucer:
		_saucer.rotation.y += dt * 0.12
		_saucer.position.y += sin(_t * 0.7) * dt * 0.4
	# Shadows only on the streetlights nearest the player (shadowed lights are the expensive part).
	_shadow_timer -= dt
	if player and _shadow_timer <= 0.0 and handles.has("street_lights"):
		_shadow_timer = 0.3
		var lights: Array = handles.street_lights.duplicate()
		var pp := player.global_position
		lights.sort_custom(func(a, b): return a.global_position.distance_squared_to(pp) < b.global_position.distance_squared_to(pp))
		for i in lights.size():
			lights[i].shadow_enabled = i < 5
	# TVs flicker.
	_flicker_timer -= dt
	if _flicker_timer <= 0.0 and handles.has("flicker"):
		_flicker_timer = randf_range(0.06, 0.22)
		for l in handles.flicker:
			l.light_energy = randf_range(0.15, 0.6)
			l.light_color = Color(0.45, 0.6, 1.0).lerp(Color(0.9, 0.9, 1.0), randf() * 0.5)


func _hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	var l := Label.new()
	l.text = "%s, Ohio  ·  seed %d\nWASD move · Shift sprint · F flashlight · Esc mouse" % [town.name, town.seed]
	l.position = Vector2(48, 36)
	l.add_theme_font_size_override("font_size", 20)
	l.add_theme_color_override("font_color", Color(0.93, 1.0, 0.8, 0.8))
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8))
	layer.add_child(l)
	var tw := create_tween()
	tw.tween_interval(6.0)
	tw.tween_property(l, "modulate:a", 0.0, 1.5)
	if args.has("shot"):
		l.visible = false


# --- one slot under the night lighting ---------------------------------------

func _viewer(slot: String) -> void:
	var body := StaticBody3D.new()
	add_child(body)
	TownBuild._slab(self, body, Rect2(-8, -8, 16, 16), -0.2, 0.0, Mats.sidewalk())
	Kit.spawn(slot, self, Transform3D.IDENTITY)
	var sl := SpotLight3D.new()
	sl.light_color = TownBuild.SODIUM
	sl.light_energy = 5.0
	sl.spot_range = 14.0
	sl.spot_angle = 55.0
	sl.light_volumetric_fog_energy = 1.4
	sl.shadow_enabled = true
	sl.position = Vector3(-3, 6, 3)
	add_child(sl)
	sl.look_at(Vector3(0, 0.5, 0))
	var cam := Camera3D.new()
	cam.position = Vector3(3.2, 2.0, 5.0)
	add_child(cam)
	cam.look_at(Vector3(1.0, 1.4, 0))
	var fl := SpotLight3D.new()
	fl.light_energy = 3.0
	fl.spot_range = 20.0
	fl.spot_angle = 22.0
	fl.shadow_enabled = true
	fl.light_volumetric_fog_energy = 1.2
	fl.position = cam.position + Vector3(0.3, -0.3, 0)
	add_child(fl)
	fl.look_at(Vector3(1.0, 1.4, 0))


# --- screenshots ----------------------------------------------------------------

func _shoot(path: String, secs: float) -> void:
	await get_tree().create_timer(secs).timeout
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	var abs_path := path if path.is_absolute_path() else ProjectSettings.globalize_path("res://").path_join(path)
	DirAccess.make_dir_recursive_absolute(abs_path.get_base_dir())
	img.save_png(abs_path)
	print("[Shot] saved %s (%dx%d)" % [abs_path, img.get_width(), img.get_height()])
	get_tree().quit()

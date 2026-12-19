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
##   --state carry|called|ready|caught   skip ahead: target grabbed / ship called / beams charged / dead
##   --bio                 start with Bio-sight on
##   --hunter KIND         after the call, stand a (frozen) hunter of that kind 14 m in front of you
##   --log                 print hunter states every 5 s
##   --cop                 after the call, park a cop car 16 m in front of you, light on you
##
## Keys: Q Bio-sight, E grab, C call the ship, R new town (after the run ends).

const UFO_GREEN := Color(0.6, 1.0, 0.35)
const NAMES := ["Dale", "Rhonda", "Gary", "Linda", "Doug", "Sherry", "Ron", "Tammy", "Larry", "Deb", "Mitch", "Pam"]
# Commander voice lines (generated for the Tesana build). File: assets/audio/voice/voice_<id>.mp3
const CALLS := [
	["call_01", "Commander says if you pass a Skyline, grab him a three-way. Over."],
	["call_02", "Command to ground unit. We have your coordinates, and a strong opinion about your parking. Over."],
	["call_03", "Reminder: do not eat the local food. Unless it is a Gold Star coney. Then eat two. Over."],
	["call_04", "Sensors detect a large angry dog behind you. Or a small couch. Hard to tell. Over."],
	["call_05", "Karen from accounting wants to know if the human has a good side. Over."],
	["call_06", "Be advised, the beam is running slow today. It is installing an update. Over."],
	["call_07", "We sent two saucers. One has the good snacks. Do not ask which. Over."],
	["call_08", "Please keep the abductee away from the thermostat. The last one set it to sixty-eight. Over."],
]
const HUNTER_LINE := ["hunters", "Oh, and we forgot to mention. The hunters can smell you. Good luck. Over."]
const NOTE_LINE := ["note", "Field note: not every hunter is the same. Some sprint. Some climb. Some are very, very quiet. Over."]
const KIND_HINTS := {"sprinter": "A shriek in the fog. Something out there runs in bursts.",
		"creeper": "It's too quiet. Something is creeping up on you.",
		"climber": "Fences won't stop everything out there."}

static var restarted := false

var args := {}
var town := {}
var player: Player
var handles := {}
var _shadow_timer := 0.0
var _flicker_timer := 0.0
var _saucer: Node3D
var _t := 0.0
var rules := RunRules.new()
var hud: Hud
var townies: Array[Townie] = []
var target: Townie
var target_name := ""
var bubble: MeshInstance3D
var beam_ships: Array[Node3D] = []
var hl_target: StandardMaterial3D
var hl_other: StandardMaterial3D
var hl_hunter: StandardMaterial3D
var danger := Danger.new()
var hunters: Array[Hunter] = []
var cops: Array[CopCar] = []
var radio: AudioStreamPlayer
var heart: AudioStreamPlayer
var _seed := 0
var _hunter_line_t := -1.0
var _note_t := -1.0
var _heart_t := 0.0
var _dub_t := -1.0
var _growl_t := 3.0
var _log_t := 0.0


func _ready() -> void:
	args = _parse_args(OS.get_cmdline_user_args())
	var low: bool = args.has("low")
	_environment(low)
	if args.has("viewer"):
		_viewer(args.viewer)
	else:
		var seed: int = int(args.get("seed", str(randi() % 100000))) if not restarted else randi() % 100000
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
		_start_run(seed)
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
			"seed", "pos", "viewer", "state", "hunter":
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
	s.set_meta("beam", beam)
	s.set_meta("fog", fm)
	return s


func _process(dt: float) -> void:
	_t += dt
	for s in [_saucer] + beam_ships:
		if s:
			s.rotation.y += dt * 0.12
			s.position.y += sin(_t * 0.7) * dt * 0.4
	if hud:
		_run_tick(dt)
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


# --- the run: hunt, grab, call, extract ---------------------------------------------

func _start_run(seed: int) -> void:
	_seed = seed
	rules.start(town)
	danger.start(seed)
	_audio()
	hud = Hud.new()
	add_child(hud)
	hl_target = _highlight(Color(1.0, 0.25, 0.15, 0.7))
	hl_other = _highlight(Color(1.0, 0.65, 0.2, 0.35))
	hl_hunter = _highlight(Color(0.75, 0.3, 1.0, 0.55))
	var rng := RandomNumberGenerator.new()
	rng.seed = seed + 99
	target_name = "%s, %d" % [NAMES[rng.randi() % NAMES.size()], rng.randi_range(38, 78)]
	# The target plus a handful of neighbours out in their front yards.
	var lots: Array = town.lots.filter(func(l): return l.house != null and l.id != town.target_lot)
	lots.shuffle()
	var picks: Array = [town.lots[town.target_lot]] + lots.slice(0, 5)
	for i in picks.size():
		var lot: Dictionary = picks[i]
		var t := Townie.new()
		add_child(t)
		var yard := _front_yard(lot)
		t.position = Vector3(yard.get_center().x, 0.15, yard.get_center().y)
		t.setup(yard, _door(lot.house), player, i == 0, seed * 13 + i)
		townies.append(t)
	target = townies[0]
	bubble = MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 1.05
	sm.height = 2.1
	var bm := StandardMaterial3D.new()
	bm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	bm.albedo_color = Color(0.5, 1.0, 0.35, 0.03)
	bm.emission_enabled = true
	bm.emission = UFO_GREEN
	bm.emission_energy_multiplier = 0.12
	bm.rim_enabled = true
	bm.rim = 1.0
	bm.rim_tint = 0.0
	bm.cull_mode = BaseMaterial3D.CULL_DISABLED
	sm.material = bm
	bubble.mesh = sm
	bubble.visible = false
	add_child(bubble)
	var glow := OmniLight3D.new()
	glow.light_color = UFO_GREEN
	glow.light_energy = 0.3
	glow.omni_range = 4.0
	glow.light_volumetric_fog_energy = 0.15
	bubble.add_child(glow)
	var tdir := Vector2(target.position.x, target.position.z) - Vector2(player.position.x, player.position.z)
	hud.set_objective("Find %s" % target_name, "Somewhere in %s. Q shows heat signatures through walls." % town.name)
	# Debug skips for screenshots.
	var st: String = str(args.get("state", ""))
	if st != "":
		player.position = target.position + Vector3(2.0, 0, 2.0)
		_grab()
		if st in ["called", "ready"]:
			_call()
			if st == "ready":
				rules.tick(RunRules.BEAM_CHARGE)
				var b := rules.nearest_beam(Vector2(player.position.x, player.position.z))
				player.position = Vector3(b.x + 14.0, 0.2, b.y + 6.0)
				player.look(atan2(14.0, 6.0), deg_to_rad(14.0))
				for s in beam_ships:
					s.get_meta("beam").light_energy = 14.0
					s.get_meta("fog").density = 0.35
		if st == "caught":
			_caught("tracker")
	if args.has("hunter") and rules.phase == RunRules.Phase.CALLED:
		var f := -player.global_basis.z
		var at := _xz(player.global_position) + Vector2(f.x, f.z) * 14.0
		var h := _make_hunter(str(args.hunter), at, danger.next_id)
		h.rotation.y = atan2(-f.x, -f.z)
		h.set_physics_process(false)   # a still subject for screenshots
	if args.has("cop") and rules.phase == RunRules.Phase.CALLED:
		var f2 := -player.global_basis.z
		var c := cops[0]
		var at2 := player.global_position + f2 * 16.0
		c.position = Vector3(at2.x, 0.12, at2.z)
		c.set_physics_process(false)
		var aim := player.global_position + Vector3(0, -0.2, 0)
		var org := c.global_position + Vector3(0, CopCar.ROOF + 0.1, 0)
		c.spot.global_transform = Transform3D(Basis.looking_at(aim - org, Vector3.UP), org)
		hud.set_detect(0.6)
	if args.has("bio"):
		rules.try_bio()


func _audio() -> void:
	# Radio bus: thin, crunchy, like a handset.
	var bus := AudioServer.bus_count
	AudioServer.add_bus(bus)
	AudioServer.set_bus_name(bus, "Radio")
	var hp := AudioEffectHighPassFilter.new()
	hp.cutoff_hz = 450.0
	var lp := AudioEffectLowPassFilter.new()
	lp.cutoff_hz = 3200.0
	var dist := AudioEffectDistortion.new()
	dist.mode = AudioEffectDistortion.MODE_OVERDRIVE
	dist.drive = 0.35
	for e in [hp, lp, dist]:
		AudioServer.add_bus_effect(bus, e)
	radio = AudioStreamPlayer.new()
	radio.bus = "Radio"
	radio.volume_db = 2.0
	add_child(radio)
	heart = AudioStreamPlayer.new()
	heart.stream = Sfx.thump()
	add_child(heart)


## Mothership line over the radio, with its text on screen for as long as it plays.
func _say(line: Array) -> void:
	var stream: AudioStream = load("res://assets/audio/voice/voice_%s.mp3" % line[0])
	var secs := 6.0
	if stream:
		radio.stream = stream
		radio.play()
		secs = stream.get_length() + 2.0
	hud.phone(line[1], secs)


## A one-shot 3D sound at a node.
func _sound3d(at: Node3D, stream: AudioStream, db := 0.0) -> void:
	var p := AudioStreamPlayer3D.new()
	p.stream = stream
	p.volume_db = db
	p.max_distance = 90.0
	p.unit_size = 8.0
	at.add_child(p)
	p.play()
	p.finished.connect(p.queue_free)


func _highlight(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.no_depth_test = true
	m.albedo_color = c
	m.render_priority = 10
	m.disable_fog = true
	return m


func _front_yard(lot: Dictionary) -> Rect2:
	var h: Dictionary = lot.house
	var r: Rect2 = lot.rect
	var half_d: float = h.depth * 0.5 + 2.5   # front wall + porch room
	if lot.faces_south:
		var z0: float = h.center.y + half_d
		return Rect2(r.position.x + 1.5, z0, r.size.x - 3.0, maxf(1.0, r.end.y - 1.5 - z0))
	var z1: float = h.center.y - half_d
	return Rect2(r.position.x + 1.5, r.position.y + 1.5, r.size.x - 3.0, maxf(1.0, z1 - r.position.y - 1.5))


func _door(h: Dictionary) -> Vector3:
	var dx: float = -h.width * 0.5 + 2.0 * h.door_at + 1.0
	var dz: float = h.depth * 0.5 + (2.4 if h.porch else 0.8)
	return Basis(Vector3.UP, h.yaw) * Vector3(dx, 0.15, dz) + Vector3(h.center.x, 0, h.center.y)


func _unhandled_input(e: InputEvent) -> void:
	if not (e is InputEventKey and e.pressed and not e.echo) or hud == null:
		return
	match e.keycode:
		KEY_Q:
			rules.try_bio()
		KEY_E:
			if rules.phase == RunRules.Phase.HUNT and target.state != Townie.State.INSIDE:
				if rules.try_grab(_xz(player.global_position), _xz(target.global_position)):
					_grab()
		KEY_C:
			if rules.phase == RunRules.Phase.CARRY:
				_call()
		KEY_R:
			if rules.over():
				restarted = true
				get_tree().reload_current_scene()
		KEY_ESCAPE:
			if rules.over():
				get_tree().quit()


func _xz(v: Vector3) -> Vector2:
	return Vector2(v.x, v.z)


func _grab() -> void:
	if rules.phase == RunRules.Phase.HUNT:
		rules.phase = RunRules.Phase.CARRY
	target.grab()
	bubble.visible = true
	hud.set_objective("Call the ship", "%s is in the bubble. Press C to call the mothership." % target_name)
	hud.phone("Got the specimen? Good. Call it in and we'll send the beams.", 5.0)


func _call() -> void:
	if not rules.try_call(_xz(player.global_position)):
		return
	for b in rules.beams:
		var s := _build_saucer(Vector3(b.x, 38.0, b.y))
		s.get_meta("beam").light_energy = 0.0
		s.get_meta("fog").density = 0.0
		beam_ships.append(s)
	_say(CALLS[randi() % CALLS.size()])
	_hunter_line_t = 8.0
	danger.activate()
	# Two cruisers start at the intersections furthest from you.
	var nx := 4
	var nz := 3
	var corners: Array[Vector2i] = [Vector2i(0, 0), Vector2i(nx - 1, 0), Vector2i(0, nz - 1), Vector2i(nx - 1, nz - 1)]
	var pp := _xz(player.global_position)
	corners.sort_custom(func(a, b): return _grid(a).distance_to(pp) > _grid(b).distance_to(pp))
	for i in 2:
		var c := CopCar.new()
		add_child(c)
		c.setup(corners[i], nx, nz, player, _seed * 5 + i)
		cops.append(c)


func _grid(n: Vector2i) -> Vector2:
	return Vector2(TownGen.STREET * 0.5 + n.x * TownGen.PITCH_X, TownGen.STREET * 0.5 + n.y * TownGen.PITCH_Z)


func _los(a: Vector2, b: Vector2) -> bool:
	var q := PhysicsRayQueryParameters3D.create(Vector3(a.x, 1.5, a.y), Vector3(b.x, 1.5, b.y), 1, [player.get_rid()])
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()


func _make_hunter(kind: String, at: Vector2, start_id: int) -> Hunter:
	var h := Hunter.new()
	add_child(h)
	h.position = Vector3(at.x, 0.3, at.y)
	h.setup(kind, danger, player, start_id, _seed * 3 + hunters.size())
	hunters.append(h)
	return h


## A new hunter steps onto your trail out of your sight (a crumb at least 45 m back), or out of
## the woods near where the trail starts and rushes to it.
func _spawn_hunter(kind: String) -> void:
	var pp := _xz(player.global_position)
	var h: Hunter = null
	for k in range(danger.crumbs.size() - 1, -1, -1):
		var c: Dictionary = danger.crumbs[k]
		var d: float = c.pos.distance_to(pp)
		if d >= 45.0 and (d >= 62.0 or not _los(c.pos, pp)) and hunters.all(func(o): return o.xz().distance_to(c.pos) > 20.0):
			h = _make_hunter(kind, c.pos, c.id + 1)
			break
	if h == null:
		var ref: Vector2 = danger.crumbs[0].pos if not danger.crumbs.is_empty() else pp
		var size: Vector2 = town.size
		var best := Vector2.ZERO
		var bd := INF
		for k in 36:
			var a := TAU * k / 36.0
			var p := size * 0.5 + Vector2(cos(a) * (size.x * 0.5 + 12.0), sin(a) * (size.y * 0.5 + 12.0))
			if p.distance_to(pp) < 70.0 or hunters.any(func(o): return o.xz().distance_to(p) < 40.0):
				continue
			if p.distance_to(ref) < bd:
				bd = p.distance_to(ref)
				best = p
		if bd == INF:
			best = size * 0.5 + Vector2(size.x * 0.6, 0)
		h = _make_hunter(kind, best, 0)
		h.rush_to(ref)
	print("[Run] %s hunter enters at (%.0f, %.0f), %.0f m from you" % [kind, h.position.x, h.position.z, h.xz().distance_to(pp)])
	if kind != "creeper":
		_sound3d(h, Sfx.growl(), 4.0)
	if KIND_HINTS.has(kind):
		get_tree().create_timer(3.5).timeout.connect(func(): if not rules.over(): hud.note(KIND_HINTS[kind], 4.5))


func _caught(by: String) -> void:
	rules.caught()
	print("[Run] caught by a %s at %.1f s" % [by, rules.time])
	hud.set_danger(1.0)
	hud.show_caught(town.name, target_name, rules.extract_time, by)
	player.set_physics_process(false)
	player.flashlight.visible = false
	var cam := player.cam
	var tw := create_tween().set_parallel()
	tw.tween_property(cam, "position:y", 0.35, 0.8).set_ease(Tween.EASE_IN)
	tw.tween_property(cam, "rotation:z", 1.1, 1.2)
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	heart.stop()
	for c in cops:
		c.siren.stop()


func _run_tick(dt: float) -> void:
	if rules.over():
		rules.events.clear()
		return
	rules.tick(dt)
	_danger_tick(dt)
	if rules.over():
		return
	player.speed_mul = rules.speed_mul()
	var pp := _xz(player.global_position)
	# Bio-sight: everyone glows through walls; the target glows red with a name tag.
	var bio := rules.bio_active()
	for t in townies:
		t.set_highlight((hl_target if t.is_target else hl_other) if bio and t.visible else null)
	for h in hunters:
		h.set_highlight(hl_hunter if bio else null)
	var cam := player.cam
	var head := target.global_position + Vector3(0, 2.2, 0)
	var show := bio and target.visible and rules.phase == RunRules.Phase.HUNT and not cam.is_position_behind(head)
	hud.mark(show, cam.unproject_position(head) if show else Vector2.ZERO,
			"▼ %s  %d m" % [target_name.get_slice(",", 0).to_upper(), int(pp.distance_to(_xz(target.global_position)))])
	hud.set_bio(bio, rules.bio_cooldown, RunRules.BIO_COOLDOWN, rules.bio_left, RunRules.BIO_DURATION)
	if bubble.visible:
		bubble.global_position = target.global_position + Vector3(0, 0.85, 0)
	match rules.phase:
		RunRules.Phase.HUNT:
			var d := pp.distance_to(_xz(target.global_position))
			if target.state == Townie.State.INSIDE:
				hud.set_prompt("They ran inside. Wait for them to come back out.")
			elif d <= RunRules.GRAB_RANGE:
				hud.set_prompt("E  GRAB %s" % target_name.get_slice(",", 0).to_upper())
			else:
				hud.set_prompt("")
		RunRules.Phase.CARRY:
			hud.set_prompt("C  CALL THE MOTHERSHIP")
		RunRules.Phase.CALLED:
			hud.set_prompt("")
			var b := rules.nearest_beam(pp)
			var to := b - pp
			var fwd := -player.global_basis.z
			var bearing := atan2(fwd.x * to.y - fwd.z * to.x, fwd.x * to.x + fwd.z * to.y)
			hud.set_beam(true, to.length(), bearing, rules.beams_ready(), rules.charge_left)
			# Beams fade in while they charge.
			var k := 1.0 - rules.charge_left / RunRules.BEAM_CHARGE
			for s in beam_ships:
				s.get_meta("beam").light_energy = 14.0 * k
				s.get_meta("fog").density = 0.35 * k
			hud.set_objective("Reach a beam", "Get %s to a beam. %s" % [target_name.get_slice(",", 0),
					"They're ready." if rules.beams_ready() else "They're still charging."])
			if rules.check_extract(pp):
				hud.show_results(town.name, target_name, rules.extract_time)
				player.set_physics_process(false)
				Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	rules.events.clear()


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


# --- hunters, cops, hiding, dying ----------------------------------------------

func _danger_tick(dt: float) -> void:
	var pp := _xz(player.global_position)
	var moving := Vector2(player.velocity.x, player.velocity.z).length() > 0.4
	var hidden := Danger.in_bush(town.bushes, pp)
	var n := danger.tick(dt, pp, moving, hidden)
	for k in n:
		_spawn_hunter(danger.kind_of(danger.spawned - n + k))
	for e in danger.events:
		match e:
			"cold":
				if not hunters.is_empty():
					hud.note("Your scent trail has gone cold. Stay still.", 3.5)
	danger.events.clear()
	# Mothership follow-ups after the call.
	if _hunter_line_t > 0.0:
		_hunter_line_t -= dt
		if _hunter_line_t <= 0.0:
			_say(HUNTER_LINE)
			_note_t = 11.0
	if _note_t > 0.0:
		_note_t -= dt
		if _note_t <= 0.0:
			_say(NOTE_LINE)
	# Hunters: catch, sounds, how close the nearest one is.
	var nearest := INF
	var loud := INF
	for h in hunters:
		h.player_hidden = hidden
		var d := h.xz().distance_to(pp)
		for e in h.events:
			match e:
				"shriek":
					_sound3d(h, Sfx.shriek(), 2.0)
				"lunge", "climb":
					_sound3d(h, Sfx.whoosh(), 0.0)
				"roar":
					if h.kind != "creeper":
						_sound3d(h, Sfx.growl(), 6.0)
		h.events.clear()
		if h.kind == "creeper":
			if d < 11.0:
				nearest = minf(nearest, d + 4.0)   # no warning until it's close
		else:
			nearest = minf(nearest, d)
			loud = minf(loud, d)
		if Danger.caught(d, hidden):
			_caught(h.kind)
			return
	_log_t -= dt
	if args.has("log") and _log_t <= 0.0:
		_log_t = 5.0
		print("[Log] t=%.0f you=(%.0f,%.0f) crumbs=%d hunters=%s" % [rules.time, pp.x, pp.y, danger.crumbs.size(),
				", ".join(hunters.map(func(h): return "%s %s %.0fm" % [h.kind, Hunter.State.keys()[h.state], h.xz().distance_to(pp)]))])
	var threat := clampf(1.0 - (nearest - 6.0) / 34.0, 0.0, 1.0) if nearest < INF else 0.0
	hud.set_danger(threat * 0.6)
	if threat > 0.05:
		_heart_t -= dt
		if _heart_t <= 0.0:
			_heart_t = 0.95 - threat * 0.6
			heart.volume_db = lerpf(-10.0, 2.0, threat)
			heart.play()
			_dub_t = 0.14
	if _dub_t > 0.0:
		_dub_t -= dt
		if _dub_t <= 0.0:
			heart.volume_db -= 4.0
			heart.play()
	if loud < 30.0:
		_growl_t -= dt
		if _growl_t <= 0.0:
			_growl_t = randf_range(3.0, 6.0)
			var hh: Hunter = hunters[0]
			for h in hunters:
				if h.kind != "creeper" and h.xz().distance_to(pp) < hh.xz().distance_to(pp):
					hh = h
			_sound3d(hh, Sfx.growl(), 2.0)
	# Cops: spotlight meter, being spotted.
	var meter := 0.0
	var blocked := false
	for c in cops:
		c.player_hidden = hidden
		meter = maxf(meter, c.meter / Danger.SPOT_TIME)
		blocked = blocked or c.blocked
		if c.spotted:
			c.spotted = false
			danger.spotted(pp)
			print("[Run] spotted by a cop at %.1f s" % rules.time)
			_sound3d(player, Sfx.alert(), 0.0)
			hud.note("SPOTTED!  HUNTERS ALERTED", 3.0, Hud.DANGER)
			hud.phone("Police radio: suspect sighted. All units, converge on my location.", 4.0)
	hud.set_detect(meter)
	hud.set_cover(hidden or blocked)
	if hidden or blocked:
		hud.cover.text = "IN COVER" if hidden else "OUT OF THE SPOTLIGHT"

class_name CopCar
extends AnimatableBody3D
## A sheriff's cruiser that shows up after the call. Ported from the Tesana build (CopCar):
## drives the street grid in the right lane, picks a random turn at each intersection, and
## sweeps a roof spotlight side to side. Hold still in its light for Danger.SPOT_TIME and it
## spots you (main raises the alert). Bushes and anything solid between you and the car
## block the light.

const SPEED := 8.5
const LANE := 2.2
const SPOT_RANGE := 32.0
const SPOT_HALF := 0.2        # radians either side of the beam's centre
const ROOF := 1.75

var player: Player
var player_hidden := false
var meter := 0.0              # 0..SPOT_TIME, how close it is to spotting you
var blocked := false          # the light is on you but something is in the way
var spotted := false          # set the frame it spots you; main clears it
var spot: SpotLight3D
var siren: AudioStreamPlayer3D
var _nx := 4
var _nz := 3
var _from := Vector2i.ZERO
var _to := Vector2i.ZERO
var _heading := 0.0
var _spot_yaw := 0.0
var _sweep := 0.0
var _lock := 0.0
var _cooldown := 4.0
var _bar: Array[OmniLight3D] = []
var _bar_glow: Array[MeshInstance3D] = []
var _rng := RandomNumberGenerator.new()
var _t := 0.0


func setup(start: Vector2i, nodes_x: int, nodes_z: int, p_player: Player, seed: int) -> void:
	player = p_player
	_nx = nodes_x
	_nz = nodes_z
	_rng.seed = seed
	_sweep = _rng.randf() * TAU
	_from = start
	var nb := _neighbours(start)
	_to = nb[_rng.randi() % nb.size()]
	var p := _node(start)
	var d := (_node(_to) - p).normalized()
	_heading = atan2(d.x, d.y)
	_spot_yaw = _heading
	position = Vector3(p.x, 0.12, p.y)
	rotation.y = _heading
	sync_to_physics = false
	Kit.spawn("veh_cruiser", self, Transform3D.IDENTITY)
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(1.9, 1.5, 4.9)
	col.shape = box
	col.position.y = 0.8
	add_child(col)
	for i in 2:
		var c := Color(1.0, 0.08, 0.05) if i == 0 else Color(0.1, 0.25, 1.0)
		var l := OmniLight3D.new()
		l.light_color = c
		l.omni_range = 16.0
		l.light_energy = 0.0
		l.light_volumetric_fog_energy = 1.5
		l.position = Vector3(-0.3 + 0.6 * i, 1.85, -0.25)
		add_child(l)
		_bar.append(l)
		var g := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.5, 0.12, 0.26)
		bm.material = Mats.glow(c, 8.0)
		g.mesh = bm
		g.position = Vector3(-0.3 + 0.6 * i, 1.76, -0.25)
		add_child(g)
		_bar_glow.append(g)
	for hx in [-0.65, 0.65]:
		var hl := SpotLight3D.new()
		hl.light_color = Color(1.0, 0.95, 0.85)
		hl.light_energy = 3.0
		hl.spot_range = 22.0
		hl.spot_angle = 30.0
		hl.light_volumetric_fog_energy = 1.0
		hl.position = Vector3(hx, 0.75, 2.5)
		hl.rotation = Vector3(-0.08, PI, 0)   # SpotLight shines down -Z; the car faces +Z
		add_child(hl)
	spot = SpotLight3D.new()
	spot.light_color = Color(0.88, 0.93, 1.0)
	spot.light_energy = 9.0
	spot.spot_range = 46.0
	spot.spot_angle = rad_to_deg(SPOT_HALF) + 1.0
	spot.spot_attenuation = 0.6
	spot.light_volumetric_fog_energy = 1.2
	spot.shadow_enabled = true
	spot.top_level = true
	add_child(spot)
	siren = AudioStreamPlayer3D.new()
	siren.stream = Sfx.siren()
	siren.volume_db = -14.0
	siren.max_distance = 140.0
	siren.unit_size = 12.0
	add_child(siren)
	siren.play()


func _node(n: Vector2i) -> Vector2:
	return Vector2(TownGen.STREET * 0.5 + n.x * TownGen.PITCH_X, TownGen.STREET * 0.5 + n.y * TownGen.PITCH_Z)


func _neighbours(n: Vector2i) -> Array[Vector2i]:
	var out: Array[Vector2i] = []
	for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
		var m: Vector2i = n + d
		if m.x >= 0 and m.y >= 0 and m.x < _nx and m.y < _nz:
			out.append(m)
	return out


func xz() -> Vector2:
	return Vector2(global_position.x, global_position.z)


func _physics_process(dt: float) -> void:
	if player == null:
		return
	_t += dt
	_drive(dt)
	_lights()
	_detect(dt)


func _drive(dt: float) -> void:
	var a := _node(_from)
	var b := _node(_to)
	var dir := (b - a).normalized()
	var aim := b + Vector2(-dir.y, dir.x) * LANE   # right-hand lane
	var want := atan2(aim.x - position.x, aim.y - position.z)
	_heading = lerp_angle(_heading, want, 1.0 - exp(-2.6 * dt))
	var slow := 0.25 if _lock > 0.0 else 1.0
	position += Vector3(sin(_heading), 0, cos(_heading)) * SPEED * slow * dt
	rotation.y = _heading
	if Vector2(position.x, position.z).distance_to(b) < 7.0:
		var options: Array = _neighbours(_to).filter(func(n): return n != _from)
		var prev := _from
		_from = _to
		_to = options[_rng.randi() % options.size()] if not options.is_empty() else prev


func _lights() -> void:
	var ph := int(_t * 5.0) % 2
	_bar[0].light_energy = 2.5 * ph
	_bar[1].light_energy = 2.5 * (1 - ph)
	_bar_glow[0].visible = ph == 1
	_bar_glow[1].visible = ph == 0


func _detect(dt: float) -> void:
	var you := Vector2(player.global_position.x, player.global_position.z)
	var to := you - xz()
	var d := to.length()
	if _lock > 0.0:
		_lock -= dt
		_spot_yaw = lerp_angle(_spot_yaw, atan2(to.x, to.y), 1.0 - exp(-5.0 * dt))
	else:
		_sweep += dt * 0.55
		var want := _heading + sin(_sweep) * 1.35
		_spot_yaw = lerp_angle(_spot_yaw, want, 1.0 - exp(-5.0 * dt))
	var origin := global_position + Vector3(0, ROOF + 0.1, 0)
	var aim := origin + Vector3(sin(_spot_yaw) * 22.0, -ROOF - 0.2, cos(_spot_yaw) * 22.0)
	spot.global_transform = Transform3D(Basis.looking_at(aim - origin, Vector3.UP), origin)
	_cooldown -= dt
	blocked = false
	var in_light := false
	if d < SPOT_RANGE and absf(angle_difference(_spot_yaw, atan2(to.x, to.y))) < SPOT_HALF + 0.04:
		var q := PhysicsRayQueryParameters3D.create(origin, player.global_position + Vector3(0, 1.2, 0), 1,
				[get_rid(), player.get_rid()])
		var clear := get_world_3d().direct_space_state.intersect_ray(q).is_empty()
		if clear and not player_hidden:
			in_light = absf(angle_difference(_spot_yaw, atan2(to.x, to.y))) < SPOT_HALF
		else:
			blocked = true
	if _cooldown > 0.0:
		meter = maxf(0.0, meter - dt * Danger.SPOT_DECAY)
		return
	var r: Array = Danger.spot_step(meter, dt, in_light)
	meter = r[0]
	if r[1]:
		spotted = true
		_cooldown = Danger.SPOT_COOLDOWN
		_lock = 2.2

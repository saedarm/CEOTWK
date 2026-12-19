class_name Hunter
extends CharacterBody3D
## An alien hunter. Behaviour ported from the Tesana build (src/actors.ts Hunter), speeds
## scaled to this game's player (Tesana sprint 8.4 m/s, ours 6.5, so x0.77).
##
## TRACK   walks your scent trail crumb by crumb (Danger.crumbs). Far behind = hurries.
## CHASE   can see you: straight at you. Loses you after LOST_AFTER s out of sight, then picks
##         the trail back up, or searches.
## RUSH    a cop spotted you: runs to that spot, then searches.
## SEARCH  wanders round the last known spot; the spot slowly drifts toward you.
##
## Kinds: tracker (plain), sprinter (shrieks, then bursts), creeper (silent, lunges up close),
## climber (jumps over what blocks it).

enum State { TRACK, CHASE, RUSH, SEARCH }

const TRACK_SPEED := 3.6
const CHASE_SPEED := 5.0
const SEARCH_SPEED := 2.3
const BURST_SPEED := 7.1
const LOST_AFTER := 2.2
const TINTS := {"tracker": Color(0.13, 0.16, 0.13), "sprinter": Color(0.2, 0.11, 0.11),
		"creeper": Color(0.035, 0.04, 0.045), "climber": Color(0.14, 0.18, 0.09)}

var kind := "tracker"
var state := State.TRACK
var danger: Danger
var player: Player
var player_hidden := false
var next_id := 0
var events: Array[String] = []   # "shriek", "lunge", "climb", "roar" for main to play
var speed := 0.0
var model: Node3D
var slit: OmniLight3D
var _lost := 0.0
var _search_t := 0.0
var _search_center := Vector2.ZERO
var _wander := Vector2.ZERO
var _rush := Vector2.ZERO
var _seen_alert := 0
var _stuck := 0.0
var _side_t := 0.0
var _side_dir := 1.0
var _burst_cd := 3.0
var _burst := 0.0
var _tele := 0.0
var _lunge_cd := 3.0
var _lunge := 0.0
var _bob := 0.0
var _rng := RandomNumberGenerator.new()


func setup(p_kind: String, p_danger: Danger, p_player: Player, start_id: int, seed: int) -> void:
	kind = p_kind
	danger = p_danger
	player = p_player
	next_id = start_id
	_rng.seed = seed
	_burst_cd = _rng.randf_range(3.0, 5.0)
	collision_layer = 4
	collision_mask = 1
	floor_max_angle = deg_to_rad(60.0)   # lets a 0.35 m capsule step up a 15 cm curb
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.35
	cap.height = 2.5
	col.shape = cap
	col.position.y = 1.25
	add_child(col)
	model = Kit.spawn("char_hunter", self, Transform3D.IDENTITY)
	if model is MeshInstance3D:
		(model as MeshInstance3D).set_surface_override_material(Kit.Surf.SIDING, Mats.flat(TINTS[kind], 0.55, 0.1))
	# The heat-pit slit lights the fog in front of its face once it has your scent.
	slit = OmniLight3D.new()
	slit.light_color = Color(1.0, 0.45, 0.1)
	slit.omni_range = 2.5
	slit.light_energy = 0.4
	slit.light_volumetric_fog_energy = 0.6
	slit.position = Vector3(0, 2.43, 0.6)
	add_child(slit)
	if kind == "creeper":
		slit.light_energy = 0.0   # gives nothing away
	_search_center = Vector2(position.x, position.z)


func rush_to(p: Vector2) -> void:
	state = State.RUSH
	_rush = p


func set_highlight(mat: Material) -> void:
	for n in [model] + model.find_children("*", "MeshInstance3D", true, false):
		if n is MeshInstance3D:
			n.material_overlay = mat


func xz() -> Vector2:
	return Vector2(global_position.x, global_position.z)


func _you() -> Vector2:
	return Vector2(player.global_position.x, player.global_position.z)


func sees() -> bool:
	var d := xz().distance_to(_you())
	if d > Danger.SEE_RANGE or (player_hidden and d > 2.4):
		return false
	var q := PhysicsRayQueryParameters3D.create(global_position + Vector3(0, 2.3, 0),
			player.global_position + Vector3(0, 1.2, 0), 1, [get_rid(), player.get_rid()])
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()


func _physics_process(dt: float) -> void:
	if danger == null:
		return
	var d := xz().distance_to(_you())
	var seen := sees()
	speed = 0.0
	if not danger.alert.is_empty() and danger.alert.id != _seen_alert:
		_seen_alert = danger.alert.id
		rush_to(danger.alert.pos)
	if seen and state != State.CHASE:
		state = State.CHASE
		_lost = 0.0
		events.append("roar")
	_specials(dt, d, seen)
	match state:
		State.TRACK:
			var c := danger.crumb_from(next_id)
			if c.is_empty():
				_start_search(_you() if danger.crumbs.is_empty() else danger.crumbs.back().pos)
			else:
				next_id = c.id
				var lag: float = (danger.next_id - next_id) * Danger.CRUMB_SPACING
				if _step(c.pos, CHASE_SPEED * 0.95 if lag > 40.0 else TRACK_SPEED, dt) < 1.3:
					next_id += 1
		State.CHASE:
			if seen:
				_lost = 0.0
				_step(_you(), CHASE_SPEED, dt)
			else:
				_lost += dt
				_step(_you(), CHASE_SPEED * 0.8, dt)
				if _lost > LOST_AFTER:
					var id := danger.nearest_crumb(xz())
					if id >= 0:
						state = State.TRACK
						next_id = id
					else:
						_start_search(xz())
		State.RUSH:
			if _step(_rush, CHASE_SPEED * 0.92, dt) < 2.0:
				_start_search(_rush)
		State.SEARCH:
			_search_t += dt
			var id := danger.nearest_crumb(xz())
			if id >= 0 and danger.crumbs.size() > 1:
				state = State.TRACK
				next_id = id
			else:
				# The scent slowly pulls the search toward you.
				if _search_t > 9.0:
					_search_center += (_you() - _search_center).normalized() * 1.3 * dt
				if xz().distance_to(_wander) < 1.2 or _search_t < 0.05:
					var a := _rng.randf() * TAU
					_wander = _search_center + Vector2(cos(a), sin(a)) * _rng.randf_range(2.0, 9.0)
				_step(_wander, SEARCH_SPEED, dt)
	_animate(dt)


func _start_search(at: Vector2) -> void:
	state = State.SEARCH
	_search_t = 0.0
	_search_center = at
	_wander = at


func _specials(dt: float, d: float, seen: bool) -> void:
	match kind:
		"sprinter":
			if _tele > 0.0:
				_tele -= dt
				if _tele <= 0.0:
					_burst = 1.15
			elif _burst > 0.0:
				_burst -= dt
			else:
				_burst_cd -= dt
				if _burst_cd <= 0.0 and (seen or (state == State.TRACK and d < 70.0)):
					_tele = 0.6
					_burst_cd = _rng.randf_range(4.5, 7.0)
					events.append("shriek")
		"creeper":
			_lunge_cd -= dt
			if _lunge > 0.0:
				_lunge -= dt
			elif seen and d < 8.0 and _lunge_cd <= 0.0:
				_lunge = 0.9
				_lunge_cd = 6.0
				events.append("lunge")


func _adjust(spd: float) -> float:
	match kind:
		"sprinter":
			return 0.0 if _tele > 0.0 else BURST_SPEED if _burst > 0.0 else spd * 0.88
		"creeper":
			return BURST_SPEED if _lunge > 0.0 else spd * 0.78
	return spd


## Moves toward `goal`; returns the distance still to go. Sidesteps when blocked; a climber
## jumps instead.
func _step(goal: Vector2, spd: float, dt: float) -> float:
	spd = _adjust(spd)
	var to := goal - xz()
	var dist := to.length()
	if dist < 0.05:
		return 0.0
	var dir := to / dist
	if _side_t > 0.0:
		_side_t -= dt
		dir = (dir + Vector2(-dir.y, dir.x) * _side_dir).normalized()
	var before := xz()
	velocity.x = dir.x * spd
	velocity.z = dir.y * spd
	velocity.y = 0.0 if is_on_floor() and velocity.y <= 0.0 else velocity.y - 14.0 * dt
	move_and_slide()
	var moved := xz().distance_to(before)
	_stuck = _stuck + dt if moved < spd * dt * 0.4 else 0.0
	if _stuck > 0.5:
		_stuck = 0.0
		if kind == "climber" and is_on_floor():
			velocity.y = 7.5
			events.append("climb")
		else:
			_side_t = 0.8
			_side_dir = 1.0 if _rng.randf() < 0.5 else -1.0
	rotation.y = lerp_angle(rotation.y, atan2(dir.x, dir.y), 1.0 - exp(-6.0 * dt))
	speed = spd
	return maxf(0.0, dist - moved)


func _animate(dt: float) -> void:
	# Stand-in has no rig: lope (bob), lean into the run, crouch to shriek, sniff while searching.
	_bob += dt * speed * 1.4
	model.position.y = absf(sin(_bob)) * 0.08 * clampf(speed / 3.0, 0.0, 1.0)
	var lean := clampf(speed / BURST_SPEED, 0.0, 1.0) * 0.35
	if _tele > 0.0:
		lean = -0.25
	model.rotation.x = lerpf(model.rotation.x, lean, 1.0 - exp(-8.0 * dt))
	model.rotation.y = sin(Time.get_ticks_msec() * 0.004) * 0.6 if state == State.SEARCH else 0.0
	if kind != "creeper":
		var want := 2.5 if state == State.CHASE else 0.9 if state in [State.TRACK, State.RUSH] else 0.4
		slit.light_energy = lerpf(slit.light_energy, want, 1.0 - exp(-3.0 * dt))

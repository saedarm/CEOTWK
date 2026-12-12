class_name Townie
extends CharacterBody3D
## A townsperson out in their front yard at night. Wanders, notices the player, runs for the
## front door. Reaching the door means they're inside; they come back out a while later.
## The target is grabbed into the tractor bubble and floats behind the player.

enum State { WANDER, FLEE, INSIDE, CARRIED }

const WALK := 1.2
const RUN := 4.6              # slower than the player's sprint, so a chase can be won
const NOTICE_NEAR := 5.0      # always notices you this close
const NOTICE_LIGHT := 14.0    # notices your flashlight on them this far
const INSIDE_TIME := 18.0
const SKIN := [Color(0.95, 0.78, 0.65), Color(0.78, 0.57, 0.42), Color(0.55, 0.38, 0.27), Color(0.36, 0.25, 0.18)]
const CLOTHES := [Color(0.55, 0.42, 0.3), Color(0.2, 0.25, 0.4), Color(0.6, 0.6, 0.62), Color(0.35, 0.12, 0.12), Color(0.18, 0.3, 0.22)]

var is_target := false
var state := State.WANDER
var yard: Rect2          # world XZ rect they wander in
var door: Vector3        # where they vanish inside
var player: Player
var _goal := Vector3.ZERO
var _wait := 0.0
var _inside_left := 0.0
var _rng := RandomNumberGenerator.new()
var _bob := 0.0
var body_mesh: MeshInstance3D


func setup(p_yard: Rect2, p_door: Vector3, p_player: Player, target: bool, seed: int) -> void:
	yard = p_yard
	door = p_door
	player = p_player
	is_target = target
	_rng.seed = seed
	collision_layer = 2
	collision_mask = 1
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.3
	cap.height = 1.75
	col.shape = cap
	col.position.y = 0.875
	add_child(col)
	# Placeholder person (slot char_townie_a): body capsule + head.
	var skin: Color = SKIN[_rng.randi() % SKIN.size()]
	var cloth: Color = CLOTHES[_rng.randi() % CLOTHES.size()]
	body_mesh = MeshInstance3D.new()
	var bm := CapsuleMesh.new()
	bm.radius = 0.24
	bm.height = 1.45
	bm.material = Mats.flat(cloth, 0.8)
	body_mesh.mesh = bm
	body_mesh.position.y = 0.73
	add_child(body_mesh)
	var head := MeshInstance3D.new()
	var hm := SphereMesh.new()
	hm.radius = 0.13
	hm.height = 0.27
	hm.material = Mats.flat(skin, 0.6)
	head.mesh = hm
	head.position.y = 1.62
	body_mesh.add_child(head)
	head.position = Vector3(0, 0.89, 0)
	_pick_goal()


func set_highlight(mat: Material) -> void:
	body_mesh.material_overlay = mat
	for c in body_mesh.get_children():
		if c is MeshInstance3D:
			c.material_overlay = mat


func grab() -> void:
	state = State.CARRIED
	collision_layer = 0
	collision_mask = 0


func _pick_goal() -> void:
	_goal = Vector3(_rng.randf_range(yard.position.x, yard.end.x), position.y, _rng.randf_range(yard.position.y, yard.end.y))
	_wait = _rng.randf_range(1.0, 5.0)


func _physics_process(dt: float) -> void:
	match state:
		State.CARRIED:
			_carried(dt)
			return
		State.INSIDE:
			_inside_left -= dt
			if _inside_left <= 0.0:
				state = State.WANDER
				visible = true
				collision_layer = 2
				position = door
				_pick_goal()
			return
	if state == State.WANDER and _noticed():
		state = State.FLEE
	var goal := door if state == State.FLEE else _goal
	var to := goal - position
	to.y = 0.0
	var speed := RUN if state == State.FLEE else WALK
	if state == State.WANDER and to.length() < 0.4:
		_wait -= dt
		velocity.x = 0.0
		velocity.z = 0.0
		if _wait <= 0.0:
			_pick_goal()
	elif state == State.FLEE and to.length() < 0.7:
		state = State.INSIDE
		_inside_left = INSIDE_TIME
		visible = false
		collision_layer = 0
		return
	else:
		var dir := to.normalized()
		velocity.x = dir.x * speed
		velocity.z = dir.z * speed
		rotation.y = lerp_angle(rotation.y, atan2(dir.x, dir.z), 1.0 - exp(-10.0 * dt))
	velocity.y = 0.0 if is_on_floor() else velocity.y - 9.8 * dt
	move_and_slide()
	# Bob while walking.
	var hs := Vector2(velocity.x, velocity.z).length()
	_bob += dt * hs * 3.0
	body_mesh.position.y = 0.73 + absf(sin(_bob)) * 0.04 * clampf(hs, 0.0, 1.0)


func _noticed() -> bool:
	if player == null:
		return false
	var d := player.global_position.distance_to(global_position)
	if d < NOTICE_NEAR:
		return true
	if d < NOTICE_LIGHT and player.flashlight.visible:
		var fwd := -player.cam.global_basis.z
		var to_me := (global_position + Vector3(0, 1.2, 0) - player.cam.global_position).normalized()
		return fwd.dot(to_me) > 0.94
	return false


func _carried(dt: float) -> void:
	# Float ahead and to the left of the player, flailing, so you can see who you've got.
	_bob += dt
	var b := player.global_basis
	var want := player.global_position - b.z * 3.4 - b.x * 2.4 + Vector3(0, 0.6 + sin(_bob * 1.7) * 0.18, 0)
	global_position = global_position.lerp(want, 1.0 - exp(-4.0 * dt))
	rotation = Vector3(sin(_bob * 1.3) * 0.5, rotation.y + dt * 0.8, cos(_bob * 1.1) * 0.4)

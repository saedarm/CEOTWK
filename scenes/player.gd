class_name Player
extends CharacterBody3D
## First-person alien. WASD + mouse, Shift sprint, Space jump, F flashlight, Esc frees the mouse.
## The flashlight trails the camera slightly so it sways like a hand-held light.

const WALK := 3.4
const SPRINT := 6.5
const JUMP := 4.4
const ACCEL := 12.0
const MOUSE := 0.0022
const EYE := 1.68
const LIGHT_LAG := 14.0

var cam: Camera3D
var flashlight: SpotLight3D
var autoplay := false
var speed_mul := 1.0
var _pitch := 0.0
var _bob := 0.0


func _init() -> void:
	name = "Player"
	floor_max_angle = deg_to_rad(60.0)   # step up 15 cm curbs; walls and porches still block
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.35
	cap.height = 1.85
	col.shape = cap
	col.position.y = 0.925
	add_child(col)
	cam = Camera3D.new()
	cam.position.y = EYE
	cam.fov = 78.0
	cam.near = 0.05
	cam.far = 600.0
	add_child(cam)
	flashlight = SpotLight3D.new()
	flashlight.light_color = Color(1.0, 0.95, 0.86)
	flashlight.light_energy = 4.0
	flashlight.spot_range = 38.0
	flashlight.spot_angle = 24.0
	flashlight.spot_angle_attenuation = 1.6
	flashlight.spot_attenuation = 0.9
	flashlight.light_volumetric_fog_energy = 5.0
	flashlight.shadow_enabled = true
	flashlight.light_size = 0.04
	add_child(flashlight)
	flashlight.top_level = true


func look(yaw: float, pitch: float) -> void:
	rotation.y = yaw
	_pitch = pitch
	cam.rotation.x = pitch


func _ready() -> void:
	if not autoplay and DisplayServer.get_name() != "headless":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	flashlight.global_transform = _light_target()


func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		rotation.y -= e.relative.x * MOUSE
		_pitch = clampf(_pitch - e.relative.y * MOUSE, -1.45, 1.45)
		cam.rotation.x = _pitch
	elif e is InputEventMouseButton and e.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_ESCAPE:
				Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			KEY_F:
				flashlight.visible = not flashlight.visible


func _physics_process(dt: float) -> void:
	var input := Vector2.ZERO
	if autoplay:
		input.y = -1.0
	else:
		input.x = float(Input.is_key_pressed(KEY_D)) - float(Input.is_key_pressed(KEY_A))
		input.y = float(Input.is_key_pressed(KEY_S)) - float(Input.is_key_pressed(KEY_W))
	var speed := (SPRINT if Input.is_key_pressed(KEY_SHIFT) else WALK) * speed_mul
	var dir := (transform.basis * Vector3(input.x, 0, input.y)).normalized()
	var target := dir * speed
	velocity.x = move_toward(velocity.x, target.x, ACCEL * dt * speed)
	velocity.z = move_toward(velocity.z, target.z, ACCEL * dt * speed)
	if is_on_floor():
		if Input.is_key_pressed(KEY_SPACE) and not autoplay:
			velocity.y = JUMP
	else:
		velocity.y -= 9.8 * dt
	move_and_slide()
	# Head bob while moving on the ground.
	var hs := Vector2(velocity.x, velocity.z).length()
	if is_on_floor() and hs > 0.5:
		_bob += dt * hs * 1.9
	cam.position.y = EYE + sin(_bob * 2.0) * 0.035 * clampf(hs / WALK, 0, 1)


func _process(dt: float) -> void:
	var goal := _light_target()
	var t := 1.0 - exp(-LIGHT_LAG * dt)
	flashlight.global_transform = Transform3D(
		flashlight.global_basis.orthonormalized().slerp(goal.basis.orthonormalized(), t),
		goal.origin)


func _light_target() -> Transform3D:
	# Held low and to the right of the eye, aimed where the camera looks.
	var b := cam.global_basis
	return Transform3D(b, cam.global_position + b * Vector3(0.22, -0.28, -0.1))

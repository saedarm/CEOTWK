class_name Danger
extends RefCounted
## What hunts you after the call, as plain data (numbers from the Tesana build, src/data.ts).
##
## - Your scent: a breadcrumb every CRUMB_SPACING metres you move. Crumbs fade after CRUMB_LIFE.
##   Hunters walk the trail crumb by crumb toward its head (you).
## - Sit still inside a bush for COLD_TIME and the whole trail goes cold.
## - The call brings FIRST_HUNTERS hunters, then one more every HUNTER_EVERY seconds, up to
##   MAX_HUNTERS. Kinds: a tracker first, then the other three in a seeded order.
## - A cop spotlight that stays on you for SPOT_TIME raises an alert: every hunter rushes to
##   where you were standing.
## The scene feeds positions in; events go out in `events` for the HUD and sound.

const CRUMB_SPACING := 1.1
const CRUMB_LIFE := 46.0
const COLD_TIME := 2.5
const FIRST_HUNTERS := 2
const HUNTER_EVERY := 22.0
const MAX_HUNTERS := 4
const CATCH := 1.5            # a hunter this close catches you...
const CATCH_HIDDEN := 1.0     # ...unless you're in a bush, then it has to be right on you
const SEE_RANGE := 24.0       # hunters can see you this far with a clear line
const SPOT_TIME := 1.0        # seconds in a cop's spotlight before you're spotted
const SPOT_DECAY := 0.8       # how fast that meter drains when the light is off you
const SPOT_COOLDOWN := 10.0   # per car, after it spots you
const KINDS := ["tracker", "sprinter", "creeper", "climber"]

var time := 0.0
var crumbs: Array = []        # {pos: Vector2, t: float, id: int}, oldest first
var next_id := 0
var still := 0.0              # seconds sitting still in a bush
var active := false
var spawned := 0
var spawn_left := 0.0
var kinds: Array = []
var alert := {}               # {pos: Vector2, id: int} after a cop spots you
var events: Array[String] = []


func start(seed: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed * 17 + 11
	var rest := ["sprinter", "creeper", "climber"]
	for i in range(rest.size() - 1, 0, -1):
		var j := rng.randi_range(0, i)
		var tmp = rest[i]
		rest[i] = rest[j]
		rest[j] = tmp
	kinds = ["tracker"] + rest


## The ship has been called: hunters start coming.
func activate() -> void:
	active = true
	spawn_left = 0.0


## Returns how many hunters to spawn this frame (their kinds are kinds[spawned - n .. spawned - 1]).
func tick(dt: float, player: Vector2, moving: bool, in_bush: bool) -> int:
	time += dt
	while not crumbs.is_empty() and time - crumbs[0].t > CRUMB_LIFE:
		crumbs.pop_front()
	# The head of the trail is always where you are now.
	if crumbs.is_empty() or (moving and player.distance_to(crumbs.back().pos) >= CRUMB_SPACING):
		crumbs.append({"pos": player, "t": time, "id": next_id})
		next_id += 1
	if in_bush and not moving:
		still += dt
		if still >= COLD_TIME and crumbs.size() > 1:
			crumbs = [crumbs.back()]   # only the spot you're sitting on is left
			events.append("cold")
	elif moving:
		still = 0.0
	if not active or spawned >= MAX_HUNTERS:
		return 0
	spawn_left -= dt
	if spawn_left > 0.0:
		return 0
	var n := FIRST_HUNTERS if spawned == 0 else 1
	n = mini(n, MAX_HUNTERS - spawned)
	spawned += n
	spawn_left = HUNTER_EVERY
	events.append("hunter")
	return n


func kind_of(index: int) -> String:
	return kinds[index] if index < kinds.size() else "tracker"


## The crumb a tracker should head for next, or {} if it has reached the head of the trail.
func crumb_from(id: int) -> Dictionary:
	if crumbs.is_empty():
		return {}
	var first: int = crumbs[0].id
	var i := maxi(0, id - first)
	return crumbs[i] if i < crumbs.size() else {}


## Id of the nearest crumb within `within` metres, or -1.
func nearest_crumb(p: Vector2, within := 9.0) -> int:
	var best := -1
	var bd := within
	for c in crumbs:
		var d: float = p.distance_to(c.pos)
		if d < bd:
			bd = d
			best = c.id
	return best


## A cop spotted you here.
func spotted(at: Vector2) -> void:
	alert = {"pos": at, "id": (alert.get("id", 0) as int) + 1}
	events.append("spotted")


static func caught(dist: float, hidden: bool) -> bool:
	return dist < (CATCH_HIDDEN if hidden else CATCH)


static func in_bush(bushes: Array, p: Vector2) -> bool:
	for b in bushes:
		if p.distance_to(b.pos) < b.r * 0.85:
			return true
	return false


## One cop car's spotlight meter. Returns [new_meter, spotted_now].
static func spot_step(meter: float, dt: float, in_light: bool) -> Array:
	if in_light:
		meter += dt
		if meter >= SPOT_TIME:
			return [0.0, true]
		return [meter, false]
	return [maxf(0.0, meter - dt * SPOT_DECAY), false]

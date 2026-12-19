class_name RunRules
extends RefCounted
## One run's rules as plain data: phases, the Bio-sight cooldown, grabbing, calling the
## ship and extracting. The scene feeds it positions; it never touches nodes.
## Things that happen are appended to `events` for the HUD and sound to read and clear.

enum Phase { HUNT, CARRY, CALLED, EXTRACTED, CAUGHT }

const BIO_DURATION := 6.0
const BIO_COOLDOWN := 20.0       # from the moment it's used
const GRAB_RANGE := 3.0
const CARRY_SPEED := 0.75        # player speed multiplier with someone in the bubble
const BEAM_COUNT := 2
const BEAM_CHARGE := 20.0        # seconds after the call before beams can lift you
const BEAM_RADIUS := 4.0
const BEAM_MIN_DIST := 70.0      # beams land at least this far from where you called

var phase := Phase.HUNT
var time := 0.0
var bio_left := 0.0              # seconds of Bio-sight remaining
var bio_cooldown := 0.0
var beams: Array[Vector2] = []
var charge_left := 0.0
var extract_time := 0.0
var events: Array[String] = []
var _rng := RandomNumberGenerator.new()
var _town: Dictionary


func start(town: Dictionary) -> void:
	_town = town
	_rng.seed = int(town.seed) * 31 + 5
	phase = Phase.HUNT


func tick(dt: float) -> void:
	time += dt
	if bio_left > 0.0:
		bio_left = maxf(0.0, bio_left - dt)
		if bio_left == 0.0:
			events.append("bio_off")
	bio_cooldown = maxf(0.0, bio_cooldown - dt)
	if phase == Phase.CALLED and charge_left > 0.0:
		charge_left = maxf(0.0, charge_left - dt)
		if charge_left == 0.0:
			events.append("beams_ready")


func bio_active() -> bool:
	return bio_left > 0.0


func over() -> bool:
	return phase in [Phase.EXTRACTED, Phase.CAUGHT]


## A hunter got you. The run ends; nothing comes home.
func caught() -> void:
	if over():
		return
	phase = Phase.CAUGHT
	extract_time = time
	events.append("caught")


func try_bio() -> bool:
	if bio_cooldown > 0.0 or over():
		events.append("denied")
		return false
	bio_left = BIO_DURATION
	bio_cooldown = BIO_COOLDOWN
	events.append("bio_on")
	return true


func try_grab(player: Vector2, target: Vector2) -> bool:
	if phase != Phase.HUNT or player.distance_to(target) > GRAB_RANGE:
		return false
	phase = Phase.CARRY
	events.append("grabbed")
	return true


func speed_mul() -> float:
	return CARRY_SPEED if phase in [Phase.CARRY, Phase.CALLED] else 1.0


func try_call(player: Vector2) -> bool:
	if phase != Phase.CARRY:
		events.append("denied")
		return false
	beams = pick_beams(_town, player, _rng)
	charge_left = BEAM_CHARGE
	phase = Phase.CALLED
	events.append("called")
	return true


func beams_ready() -> bool:
	return phase == Phase.CALLED and charge_left == 0.0


func nearest_beam(player: Vector2) -> Vector2:
	var best := Vector2.INF
	for b in beams:
		if player.distance_to(b) < player.distance_to(best):
			best = b
	return best


## Call every frame during CALLED. Returns true on the frame you extract.
func check_extract(player: Vector2) -> bool:
	if not beams_ready():
		return false
	for b in beams:
		if player.distance_to(b) <= BEAM_RADIUS:
			phase = Phase.EXTRACTED
			extract_time = time
			events.append("extracted")
			return true
	return false


## Beam sites: street intersections and mid-block road points, far from the caller,
## and far from each other so the choice matters.
static func pick_beams(town: Dictionary, from: Vector2, rng: RandomNumberGenerator) -> Array[Vector2]:
	var sites: Array[Vector2] = []
	for s in town.streets:
		var a: Vector2 = s.a
		var b: Vector2 = s.b
		var n := int(a.distance_to(b) / (TownGen.PITCH_X * 0.5))
		for i in range(1, n):
			sites.append(a.lerp(b, float(i) / n))
	var far: Array[Vector2] = []
	for p in sites:
		if p.distance_to(from) >= BEAM_MIN_DIST:
			far.append(p)
	if far.is_empty():
		far = sites
	var out: Array[Vector2] = []
	out.append(far[rng.randi() % far.size()])
	while out.size() < BEAM_COUNT and out.size() < far.size():
		# Next beam: the far site that is furthest from the ones already chosen.
		var best := far[0]
		var best_d := -1.0
		for p in far:
			var d := INF
			for q in out:
				d = minf(d, p.distance_to(q))
			if d > best_d:
				best_d = d
				best = p
		out.append(best)
	return out

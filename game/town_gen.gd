class_name TownGen
extends RefCounted
## Seed -> town layout. Plain data only (no nodes), so tests and the sim can run it headless.
##
## Coordinates are Godot metres: X east, Z south, Y up. Streets run along X and Z on a
## regular grid. Each block between streets holds a north row and a south row of lots;
## every house faces the street its lot touches.

const ROAD := 8.0          # asphalt width
const WALK := 2.0          # sidewalk width each side
const STREET := ROAD + 2.0 * WALK   # 12 m street tile (BLENDER_GUIDE 2.2)
const LOT_W := 18.0        # lot frontage
const LOT_D := 24.0        # lot depth
const LOTS_PER_ROW := 3
const BLOCK_W := LOT_W * LOTS_PER_ROW   # 48
const BLOCK_D := LOT_D * 2.0            # 48
const PITCH_X := BLOCK_W + STREET       # 60, street centreline spacing
const PITCH_Z := BLOCK_D + STREET
const SETBACK := 7.0       # sidewalk edge to front wall
const FOUNDATION := 0.4
const STOREY := 3.0
const WOODS := 30.0        # depth of the tree ring around town

const EMPTY_LOT_CHANCE := 0.12
const GARAGE_CHANCE := 0.6
const TWO_STOREY_CHANCE := 0.25
const PORCH_CHANCE := 0.55
const LIT_WINDOW_CHANCE := 0.22
const TV_WINDOW_CHANCE := 0.08
const PORCH_LIGHT_ON_CHANCE := 0.55
const BROKEN_STREETLIGHT_CHANCE := 0.15

const SIDINGS := ["brown_planks_05", "blue_painted_planks", "beige_wall_001"]
const TINTS := [Color(1, 1, 1), Color(0.82, 0.86, 0.8), Color(0.9, 0.84, 0.72),
		Color(0.7, 0.76, 0.82), Color(0.88, 0.88, 0.86), Color(0.78, 0.7, 0.62)]
const DOOR_COLORS := [Color(0.3, 0.04, 0.03), Color(0.06, 0.08, 0.06), Color(0.1, 0.12, 0.2), Color(0.55, 0.55, 0.52)]
const STREET_NAMES := ["Maple", "Elm", "Sycamore", "Buckeye", "Dogwood", "Locust", "Hickory",
		"Walnut", "Cardinal", "Sugarcreek", "Far Hills", "Whipp", "Alex-Bell", "Clyo"]
const TOWN_NAMES := ["Maple Hollow", "Bell Run", "Clover Ridge", "Stillwater Bend",
		"Possum Creek", "New Carlisle Heights", "Kettering Pines"]


## blocks_x / blocks_z: number of blocks. 3 x 2 gives 36 lots.
static func generate(seed: int, blocks_x := 3, blocks_z := 2) -> Dictionary:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed
	var t := {
		"seed": seed,
		"name": TOWN_NAMES[rng.randi() % TOWN_NAMES.size()],
		"size": Vector2(blocks_x * PITCH_X + STREET, blocks_z * PITCH_Z + STREET),
		"streets": [],   # {a: Vector2, b: Vector2, name}
		"lots": [],
		"poles": [],     # {pos: Vector2, broken: bool}
		"hydrants": [],
		"bushes": [],    # {pos: Vector2, r: float}  hiding spots; no collision
		"trees": [],     # {pos: Vector2, kind: "pine"|"maple", h: float}
		"spawn": Vector3.ZERO,
		"spawn_yaw": 0.0,
		"target_lot": -1,
	}
	var w: float = t.size.x
	var d: float = t.size.y
	var names := STREET_NAMES.duplicate()
	_shuffle(names, rng)
	# Streets: centrelines at multiples of the pitch, offset by half a street tile.
	for i in blocks_z + 1:
		var z := STREET * 0.5 + i * PITCH_Z
		t.streets.append({"a": Vector2(0, z), "b": Vector2(w, z), "name": names.pop_back() + " St"})
	for i in blocks_x + 1:
		var x := STREET * 0.5 + i * PITCH_X
		t.streets.append({"a": Vector2(x, 0), "b": Vector2(x, d), "name": names.pop_back() + " Ave"})
	# Lots.
	for bx in blocks_x:
		for bz in blocks_z:
			var x0 := STREET + bx * PITCH_X
			var z0 := STREET + bz * PITCH_Z
			for row in 2:  # 0 = north row (faces north street), 1 = south row
				for k in LOTS_PER_ROW:
					var lot := {
						"id": t.lots.size(),
						"rect": Rect2(x0 + k * LOT_W, z0 + row * LOT_D, LOT_W, LOT_D),
						"faces_south": row == 1,
						"house": null,
					}
					if rng.randf() >= EMPTY_LOT_CHANCE:
						lot.house = _house(rng, lot)
					_yard(rng, lot, t)
					t.lots.append(lot)
	# Streetlight poles every ~30 m on alternating sides; hydrants at some corners.
	for s in t.streets:
		var a: Vector2 = s.a
		var b: Vector2 = s.b
		var dir := (b - a).normalized()
		var side := Vector2(-dir.y, dir.x)
		var length := a.distance_to(b)
		var n := 0
		var along := 15.0 + rng.randf_range(0, 6)
		while along < length - 6:
			var sgn := 1.0 if n % 2 == 0 else -1.0
			var p := a + dir * along + side * sgn * (ROAD * 0.5 + 0.6)
			if not _near_intersection(p, blocks_x, blocks_z, 7.0):
				t.poles.append({"pos": p, "broken": rng.randf() < BROKEN_STREETLIGHT_CHANCE, "face": -side * sgn})
			along += rng.randf_range(26, 34)
			n += 1
	for i in blocks_x + 1:
		for j in blocks_z + 1:
			if rng.randf() < 0.5:
				var c := Vector2(STREET * 0.5 + i * PITCH_X, STREET * 0.5 + j * PITCH_Z)
				t.hydrants.append(c + Vector2(ROAD * 0.5 + 0.7, ROAD * 0.5 + 0.7))
	# Woods ring.
	var perimeter := 2.0 * (w + d)
	var count := int(perimeter / 4.0)
	for i in count:
		var u := rng.randf() * perimeter
		var depth := rng.randf_range(2, WOODS)
		var p := Vector2.ZERO
		if u < w:
			p = Vector2(u, -depth)
		elif u < w + d:
			p = Vector2(w + depth, u - w)
		elif u < 2 * w + d:
			p = Vector2(u - w - d, d + depth)
		else:
			p = Vector2(-depth, u - 2 * w - d)
		t.trees.append({"pos": p, "kind": "pine", "h": rng.randf_range(12, 19)})
	_bushes(t, seed)
	# Player spawn: sidewalk near the north-west corner, looking east down the street toward the houses.
	t.spawn = Vector3(STREET * 0.5 + ROAD * 0.5 + 1.0, 0.15, STREET * 0.5 + ROAD * 0.5 + 1.0)
	t.spawn_yaw = -PI * 0.5 - 0.35
	# Target: an occupied house as far from spawn as possible (the run starts by hunting it down).
	var best := -1.0
	for lot in t.lots:
		if lot.house == null:
			continue
		var dist := Vector2(t.spawn.x, t.spawn.z).distance_to(lot.rect.get_center())
		if dist > best:
			best = dist
			t.target_lot = lot.id
	return t


static func _house(rng: RandomNumberGenerator, lot: Dictionary) -> Dictionary:
	var garage := rng.randf() < GARAGE_CHANCE
	# 2 m modules. With a 4 m garage the whole front stays 2 m clear of the 18 m lot's sides.
	var width: int = ([10, 12] if garage else [10, 12, 12, 14])[rng.randi() % (2 if garage else 4)]
	var depth: int = [8, 8, 10][rng.randi() % 3]
	var storeys := 2 if rng.randf() < TWO_STOREY_CHANCE else 1
	var garage_left := rng.randf() < 0.5
	var total_w := width + (4 if garage else 0)
	var rect: Rect2 = lot.rect
	# House centre in world space, front wall SETBACK from the lot's street edge.
	# Seen from the street, "left" is west for a south-facing house and east for a north-facing one.
	var garage_west: bool = garage_left == lot.faces_south
	var cx := rect.position.x + (rect.size.x - total_w) * 0.5 + (4.0 if garage and garage_west else 0.0) + width * 0.5
	var cz: float
	if lot.faces_south:
		cz = rect.end.y - SETBACK - depth * 0.5
	else:
		cz = rect.position.y + SETBACK + depth * 0.5
	# Front wall module list, left to right seen from the street.
	var modules := width / 2
	var door_at := rng.randi_range(1, modules - 2)
	var front := []
	for i in modules:
		front.append("kit_wall_door_2" if i == door_at else "kit_wall_window_2" if rng.randf() < 0.7 else "kit_wall_2")
	var windows := {}   # "side:index:storey" -> "dark" | "lit" | "tv"
	var lit := 0
	for side in ["front", "back", "left", "right"]:
		for s in storeys:
			var n := modules if side in ["front", "back"] else depth / 2
			for i in n:
				var r := rng.randf()
				var state := "lit" if r < LIT_WINDOW_CHANCE else "tv" if r < LIT_WINDOW_CHANCE + TV_WINDOW_CHANCE else "dark"
				if state != "dark":
					lit += 1
				windows["%s:%d:%d" % [side, i, s]] = state
	return {
		"center": Vector2(cx, cz),
		"yaw": 0.0 if lot.faces_south else PI,   # local +Z (front) faces the street
		"width": width,
		"depth": depth,
		"storeys": storeys,
		"front": front,
		"door_at": door_at,
		"windows": windows,
		"occupied": lit > 0 or rng.randf() < 0.6,
		"garage": garage,
		"garage_left": garage_left,
		"porch": rng.randf() < PORCH_CHANCE,
		"porch_light": rng.randf() < PORCH_LIGHT_ON_CHANCE,
		"siding": SIDINGS[rng.randi() % SIDINGS.size()],
		"tint": TINTS[rng.randi() % TINTS.size()],
		"door_color": DOOR_COLORS[rng.randi() % DOOR_COLORS.size()],
	}


static func _yard(rng: RandomNumberGenerator, lot: Dictionary, t: Dictionary) -> void:
	var rect: Rect2 = lot.rect
	var street_z: float = rect.end.y if lot.faces_south else rect.position.y
	var inward := -1.0 if lot.faces_south else 1.0
	lot["props"] = []
	# Mailbox and trash cans at the curb line (just inside the lot edge).
	var mx := rect.position.x + rng.randf_range(2, rect.size.x - 2)
	lot.props.append({"slot": "street_mailbox", "pos": Vector2(mx, street_z + inward * 0.6)})
	if rng.randf() < 0.45:
		var tx := rect.position.x + rng.randf_range(1.5, rect.size.x - 1.5)
		lot.props.append({"slot": "prop_trash_can", "pos": Vector2(tx, street_z + inward * 0.9)})
		lot.props.append({"slot": "prop_trash_can", "pos": Vector2(tx + 0.75, street_z + inward * 0.95)})
	# Yard tree, back of the lot or front corner.
	if rng.randf() < 0.75:
		var back_z := (rect.position.y + 3.0) if lot.faces_south else (rect.end.y - 3.0)
		t.trees.append({"pos": Vector2(rect.position.x + rng.randf_range(2, rect.size.x - 2), back_z),
				"kind": "maple" if rng.randf() < 0.6 else "pine", "h": rng.randf_range(8, 14)})
	# Hedge along one side.
	if rng.randf() < 0.4:
		var hx := rect.position.x + 0.6 if rng.randf() < 0.5 else rect.end.x - 0.6
		lot.props.append({"slot": "prop_hedge", "pos": Vector2(hx, rect.get_center().y), "len": rect.size.y - 6.0})


## Foundation shrubs along each house front (kept clear of the door) and a few clumps in
## empty lots. Own RNG so adding them didn't change any existing town layout.
static func _bushes(t: Dictionary, seed: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed * 7 + 3
	for lot in t.lots:
		var h = lot.house
		if h == null:
			for k in 2:
				var r: Rect2 = lot.rect.grow(-4.0)
				t.bushes.append({"pos": Vector2(rng.randf_range(r.position.x, r.end.x), rng.randf_range(r.position.y, r.end.y)),
						"r": rng.randf_range(1.0, 1.5)})
			continue
		var door_x: float = -h.width * 0.5 + 2.0 * h.door_at + 1.0
		var x: float = -h.width * 0.5 + 1.0
		while x < h.width * 0.5 - 0.8:
			var r := rng.randf_range(0.75, 1.05)
			if absf(x - door_x) > 1.4 + r and rng.randf() < 0.7:
				var local := Vector3(x, 0, h.depth * 0.5 + 0.2 + r)
				var w := Basis(Vector3.UP, h.yaw) * local
				t.bushes.append({"pos": h.center + Vector2(w.x, w.z), "r": r})
			x += rng.randf_range(1.8, 2.6)


static func _near_intersection(p: Vector2, bx: int, bz: int, r: float) -> bool:
	for i in bx + 1:
		for j in bz + 1:
			if p.distance_to(Vector2(STREET * 0.5 + i * PITCH_X, STREET * 0.5 + j * PITCH_Z)) < r + ROAD * 0.5:
				return true
	return false


static func _shuffle(a: Array, rng: RandomNumberGenerator) -> void:
	for i in range(a.size() - 1, 0, -1):
		var j := rng.randi_range(0, i)
		var tmp = a[i]
		a[i] = a[j]
		a[j] = tmp


## Footprint of a house including the attached garage, in world space (axis-aligned).
static func footprint(h: Dictionary) -> Rect2:
	var c: Vector2 = h.center
	var w: float = h.width
	var dd: float = h.depth
	var r := Rect2(c.x - w * 0.5, c.y - dd * 0.5, w, dd)
	if h.garage:
		r = r.merge(garage_rect(h))
	return r


## Attached garage: 4 m wide, depth - 2 m, flush with the front wall.
static func garage_rect(h: Dictionary) -> Rect2:
	var c: Vector2 = h.center
	var w: float = h.width
	var dd: float = h.depth
	var gd := dd - 2.0
	# Facing south (yaw 0, front at +Z): viewer stands south looking north, their left is west (-X)...
	# but viewer looking north has east on the right, so "left" = west.
	# Facing north (yaw PI): viewer looks south, their left is east (+X).
	var west: bool = h.garage_left == (h.yaw == 0.0)
	var gx := (c.x - w * 0.5 - 4.0) if west else (c.x + w * 0.5)
	var front_z := (c.y + dd * 0.5) if h.yaw == 0.0 else (c.y - dd * 0.5)
	var gz := (front_z - gd) if h.yaw == 0.0 else front_z
	return Rect2(gx, gz, 4.0, gd)

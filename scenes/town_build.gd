class_name TownBuild
extends RefCounted
## Turns a TownGen layout into nodes: ground, streets, houses (from kit slots), poles, props, trees.
## Returns handles the main scene needs (lights to manage, saucer spot).

const SODIUM := Color(1.0, 0.6, 0.27)
const WARM := Color(1.0, 0.66, 0.36)
const TV := Color(0.45, 0.6, 1.0)


static func build(t: Dictionary, root: Node3D) -> Dictionary:
	var out := {"street_lights": [], "flicker": [], "colliders": null}
	var ground := StaticBody3D.new()
	ground.name = "Ground"
	root.add_child(ground)
	_ground(t, root, ground)
	var houses := Node3D.new()
	houses.name = "Houses"
	root.add_child(houses)
	for lot in t.lots:
		if lot.house != null:
			_house(lot.house, lot.id, houses, out)
		_yard(lot, root)
	_poles(t, root, out)
	for p in t.hydrants:
		Kit.spawn("street_hydrant", root, Transform3D(Basis(), Vector3(p.x, 0.15, p.y)))
	_trees(t, root)
	_bushes(t, root)
	return out


## Shrubs you can crouch in. Two or three squashed blobs each; no collision, you walk into them.
static func _bushes(t: Dictionary, root: Node3D) -> void:
	var blob := SphereMesh.new()
	blob.radius = 1.0
	blob.height = 2.0
	blob.radial_segments = 10
	blob.rings = 6
	blob.material = Mats.bush()
	var rng := RandomNumberGenerator.new()
	rng.seed = t.seed + 13
	var xf: Array[Transform3D] = []
	for b in t.bushes:
		var r: float = b.r
		for k in 3:
			var off := Vector3(rng.randf_range(-0.35, 0.35) * r, 0.0, rng.randf_range(-0.35, 0.35) * r)
			var s := r * rng.randf_range(0.7, 0.95)
			xf.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s * 0.75, s)),
					Vector3(b.pos.x, s * 0.55, b.pos.y) + off))
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = blob
	mm.instance_count = xf.size()
	for i in xf.size():
		mm.set_instance_transform(i, xf[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.name = "Bushes"
	mmi.multimesh = mm
	root.add_child(mmi)


# --- ground and streets ---------------------------------------------------

static func _slab(parent: Node3D, body: StaticBody3D, rect: Rect2, y0: float, y1: float, mat: Material, name := "") -> void:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(rect.size.x, y1 - y0, rect.size.y)
	bm.material = mat
	mi.mesh = bm
	mi.position = Vector3(rect.get_center().x, (y0 + y1) * 0.5, rect.get_center().y)
	if name != "":
		mi.name = name
	parent.add_child(mi)
	if body != null:
		var cs := CollisionShape3D.new()
		var sh := BoxShape3D.new()
		sh.size = bm.size
		cs.shape = sh
		cs.position = mi.position
		body.add_child(cs)


static func _ground(t: Dictionary, root: Node3D, body: StaticBody3D) -> void:
	var w: float = t.size.x
	var d: float = t.size.y
	var m := TownGen.WOODS + 40.0
	# Forest floor around town, road slab over the town, lawns and sidewalks on top.
	_slab(root, body, Rect2(-m, -m, w + 2 * m, d + 2 * m), -0.4, -0.01, Mats.pbr("grass_ground", Color(0.45, 0.5, 0.42)), "ForestFloor")
	_slab(root, body, Rect2(0, 0, w, d), -0.3, 0.0, Mats.road(), "Road")
	var walk := TownGen.WALK
	# Outer ring of sidewalk along the town edge.
	for r in [Rect2(0, 0, w, walk), Rect2(0, d - walk, w, walk), Rect2(0, 0, walk, d), Rect2(w - walk, 0, walk, d)]:
		_slab(root, body, r, -0.1, 0.15, Mats.sidewalk())
	# Each block: sidewalk ring, then lawn inside.
	var bx := int(round((w - TownGen.STREET) / TownGen.PITCH_X))
	var bz := int(round((d - TownGen.STREET) / TownGen.PITCH_Z))
	for i in bx:
		for j in bz:
			var blk := Rect2(TownGen.STREET + i * TownGen.PITCH_X, TownGen.STREET + j * TownGen.PITCH_Z, TownGen.BLOCK_W, TownGen.BLOCK_D)
			var ring := blk.grow(walk)
			_slab(root, body, Rect2(ring.position.x, ring.position.y, ring.size.x, walk), -0.1, 0.15, Mats.sidewalk())
			_slab(root, body, Rect2(ring.position.x, ring.end.y - walk, ring.size.x, walk), -0.1, 0.15, Mats.sidewalk())
			_slab(root, body, Rect2(ring.position.x, blk.position.y, walk, blk.size.y), -0.1, 0.15, Mats.sidewalk())
			_slab(root, body, Rect2(ring.end.x - walk, blk.position.y, walk, blk.size.y), -0.1, 0.15, Mats.sidewalk())
			_slab(root, body, blk, -0.1, 0.1, Mats.lawn(), "Lawn")
	# Centre-line dashes, skipping intersections.
	var paint := Mats.flat(Color(0.5, 0.42, 0.16), 0.55)
	for s in t.streets:
		var a: Vector2 = s.a
		var b: Vector2 = s.b
		var dir := (b - a).normalized()
		var length := a.distance_to(b)
		var along := 8.0
		while along < length - 6.0:
			var p := a + dir * along
			if not TownGen._near_intersection(p, bx, bz, 3.0):
				var sz := Vector2(3.0, 0.12) if absf(dir.x) > 0.5 else Vector2(0.12, 3.0)
				_slab(root, null, Rect2(p - sz * 0.5, sz), 0.0, 0.004, paint)
			along += 9.0


# --- houses ----------------------------------------------------------------

static func _house(h: Dictionary, lot_id: int, parent: Node3D, out: Dictionary) -> void:
	var node := Node3D.new()
	node.name = "House%d" % lot_id
	node.position = Vector3(h.center.x, 0, h.center.y)
	node.rotation.y = h.yaw
	parent.add_child(node)
	var W: float = h.width
	var D: float = h.depth
	var storeys: int = h.storeys
	var siding := Mats.siding(h.siding, h.tint)
	var door_mat := Mats.flat(h.door_color, 0.45)
	var concrete := Mats.pbr("concrete_pavement_02", Color(0.62, 0.62, 0.6))
	var body := StaticBody3D.new()
	node.add_child(body)
	var lit_count := 0

	# Foundation.
	_box(node, Vector3(0, 0.2, 0), Vector3(W + 0.04, 0.4, D + 0.04), concrete)
	_collide(body, Vector3(0, (0.4 + 3.0 * storeys) * 0.5, 0), Vector3(W, 0.4 + 3.0 * storeys, D))

	var sides := {
		"front": {"n": int(W / 2), "origin": func(i): return Vector3(-W * 0.5 + 2 * i, 0, D * 0.5), "yaw": 0.0},
		"back": {"n": int(W / 2), "origin": func(i): return Vector3(W * 0.5 - 2 * i, 0, -D * 0.5), "yaw": PI},
		"right": {"n": int(D / 2), "origin": func(i): return Vector3(W * 0.5, 0, D * 0.5 - 2 * i), "yaw": PI * 0.5},
		"left": {"n": int(D / 2), "origin": func(i): return Vector3(-W * 0.5, 0, -D * 0.5 + 2 * i), "yaw": -PI * 0.5},
	}
	var garage_side := "left" if h.garage_left else "right"
	for side in sides:
		var sd: Dictionary = sides[side]
		for s in storeys:
			for i in sd.n:
				var slot := "kit_wall_2"
				if side == "front":
					slot = h.front[i]
					if s > 0 and slot == "kit_wall_door_2":
						slot = "kit_wall_window_2"
				elif (i + s) % 3 != 1:
					slot = "kit_wall_window_2"
				# Ground-floor wall hidden behind the garage: keep it plain.
				if h.garage and s == 0 and side == garage_side and i < int(D / 2) - 1:
					slot = "kit_wall_2"
				var o: Vector3 = sd.origin.call(i) + Vector3(0, 0.4 + 3.0 * s, 0)
				var xf := Transform3D(Basis(Vector3.UP, sd.yaw), o)
				var piece := Kit.spawn(slot, node, xf)
				_ovr(piece, Kit.Surf.SIDING, siding)
				_ovr(piece, Kit.Surf.DOOR, door_mat)
				if slot == "kit_wall_window_2":
					var state: String = h.windows.get("%s:%d:%d" % [side, i, s], "dark")
					_ovr(piece, Kit.Surf.GLASS,
							Mats.glass_lit() if state == "lit" else Mats.glass_tv() if state == "tv" else Mats.glass_dark())
					if state != "dark" and lit_count < 3:
						lit_count += 1
						var spill := OmniLight3D.new()
						spill.light_color = WARM if state == "lit" else TV
						spill.light_energy = 0.7 if state == "lit" else 0.45
						spill.omni_range = 5.0
						spill.light_volumetric_fog_energy = 0.6
						spill.position = xf * Vector3(1.0, 1.5, 0.8)
						node.add_child(spill)
						if state == "tv":
							out.flicker.append(spill)
				if slot == "kit_wall_door_2" and h.porch_light:
					var pl := OmniLight3D.new()
					pl.light_color = WARM
					pl.light_energy = 1.1
					pl.omni_range = 6.5
					pl.light_volumetric_fog_energy = 1.2
					pl.position = xf * Vector3(1.7, 1.95, 0.35)
					node.add_child(pl)
					_box(node, xf * Vector3(1.7, 1.98, 0.14), Vector3(0.12, 0.16, 0.1), Mats.glow(WARM, 3.0))

	# Corner boards and roof.
	var top := 0.4 + 3.0 * storeys
	for c in [Vector2(1, 1), Vector2(-1, 1), Vector2(1, -1), Vector2(-1, -1)]:
		_box(node, Vector3(c.x * W * 0.5, 0.4 + 1.5 * storeys, c.y * D * 0.5), Vector3(0.18, 3.0 * storeys, 0.18), Mats.trim())
	var roof := MeshInstance3D.new()
	roof.mesh = Kit.gable_roof(W, D)
	roof.position = Vector3(0, top, 0)
	node.add_child(roof)

	# Attached garage.
	if h.garage:
		var gd := D - 2.0
		var gx0 := -W * 0.5 - 4.0 if h.garage_left else W * 0.5
		var gy := 0.1
		var front_z := D * 0.5
		var gnode := Node3D.new()
		node.add_child(gnode)
		var pieces := [
			["kit_wall_garage_3", Vector3(gx0, gy, front_z), 0.0],
			["kit_wall_1", Vector3(gx0 + 3.0, gy, front_z), 0.0],
			["kit_wall_2", Vector3(gx0 + 4.0, gy, front_z - gd), PI],
			["kit_wall_2", Vector3(gx0 + 2.0, gy, front_z - gd), PI],
		]
		var outer_x := gx0 if h.garage_left else gx0 + 4.0
		var outer_yaw := -PI * 0.5 if h.garage_left else PI * 0.5
		for i in int(gd / 2):
			var z := (front_z - gd + 2.0 * i) if h.garage_left else (front_z - 2.0 * i)
			pieces.append(["kit_wall_2", Vector3(outer_x, gy, z), outer_yaw])
		for p in pieces:
			var piece := Kit.spawn(p[0], gnode, Transform3D(Basis(Vector3.UP, p[2]), p[1]))
			_ovr(piece, Kit.Surf.SIDING, siding)
		var groof := MeshInstance3D.new()
		groof.mesh = Kit.gable_roof(4.0, gd, 0.3)
		groof.position = Vector3(gx0 + 2.0, gy + 3.0, front_z - gd * 0.5)
		gnode.add_child(groof)
		_box(gnode, Vector3(gx0 + 2.0, gy * 0.5, front_z - gd * 0.5), Vector3(4.0, gy, gd), concrete)
		_collide(body, Vector3(gx0 + 2.0, 1.6, front_z - gd * 0.5), Vector3(4.0, 3.1, gd))
		# Driveway out to the sidewalk.
		_box(node, Vector3(gx0 + 2.0, 0.06, front_z + TownGen.SETBACK * 0.5), Vector3(3.4, 0.12, TownGen.SETBACK), concrete)

	# Porch, steps and front walk.
	var door_x: float = -W * 0.5 + 2.0 * h.door_at + 1.0
	var walk_start := D * 0.5
	if h.porch:
		_box(node, Vector3(door_x, 0.2, D * 0.5 + 0.9), Vector3(3.2, 0.4, 1.8), concrete)
		_collide(body, Vector3(door_x, 0.2, D * 0.5 + 0.9), Vector3(3.2, 0.4, 1.8))
		for px in [-1.45, 1.45]:
			_box(node, Vector3(door_x + px, 1.65, D * 0.5 + 1.7), Vector3(0.14, 2.5, 0.14), Mats.trim())
		var pr := MeshInstance3D.new()
		var prm := BoxMesh.new()
		prm.size = Vector3(3.6, 0.1, 2.1)
		prm.material = Mats.roof()
		pr.mesh = prm
		pr.position = Vector3(door_x, 2.98, D * 0.5 + 0.95)
		pr.rotation.x = 0.12
		node.add_child(pr)
		walk_start += 1.8
	_box(node, Vector3(door_x, 0.1, walk_start + 0.3), Vector3(1.6, 0.2, 0.6), concrete)   # step
	var walk_len := D * 0.5 + TownGen.SETBACK - walk_start - 0.6
	_box(node, Vector3(door_x, 0.06, walk_start + 0.6 + walk_len * 0.5), Vector3(1.2, 0.12, walk_len), concrete)


## Material override that tolerates slot models with fewer surfaces than the placeholder.
static func _ovr(node: Node3D, surf: int, mat: Material) -> void:
	if node is MeshInstance3D and surf < node.get_surface_override_material_count():
		node.set_surface_override_material(surf, mat)


static func _box(parent: Node3D, pos: Vector3, size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	bm.material = mat
	mi.mesh = bm
	mi.position = pos
	parent.add_child(mi)
	return mi


static func _collide(body: StaticBody3D, pos: Vector3, size: Vector3) -> void:
	var cs := CollisionShape3D.new()
	var sh := BoxShape3D.new()
	sh.size = size
	cs.shape = sh
	cs.position = pos
	body.add_child(cs)


# --- yard props, poles, trees ------------------------------------------------

static func _yard(lot: Dictionary, root: Node3D) -> void:
	var hedge := Mats.flat(Color(0.05, 0.085, 0.045), 0.95)
	for p in lot.props:
		var pos := Vector3(p.pos.x, 0.1, p.pos.y)
		match p.slot:
			"prop_hedge":
				_box(root, pos + Vector3(0, 0.7, 0), Vector3(1.0, 1.4, p.len), hedge)
			"street_mailbox":
				Kit.spawn("street_mailbox", root, Transform3D(Basis(Vector3.UP, 0.0 if lot.faces_south else PI), pos))
			_:
				Kit.spawn(p.slot, root, Transform3D(Basis(Vector3.UP, randf() * TAU), pos))


static func _poles(t: Dictionary, root: Node3D, out: Dictionary) -> void:
	var lens_on := Mats.glow(SODIUM, 6.0)
	var lens_off := Mats.glass_dark()
	var wire := Mats.flat(Color(0.02, 0.02, 0.02), 0.8)
	var prev: Vector2 = Vector2.INF
	for pole in t.poles:
		var p: Vector2 = pole.pos
		var face: Vector2 = pole.face
		var yaw := atan2(face.x, face.y)
		var xf := Transform3D(Basis(Vector3.UP, yaw), Vector3(p.x, 0.0, p.y))
		var node := Kit.spawn("street_pole_light", root, xf)
		_ovr(node, Kit.Surf.GLASS, lens_off if pole.broken else lens_on)
		if not pole.broken:
			var sl := SpotLight3D.new()
			sl.light_color = SODIUM
			sl.light_energy = 3.2
			sl.spot_range = 16.0
			sl.spot_angle = 58.0
			sl.spot_attenuation = 1.1
			sl.light_volumetric_fog_energy = 2.0
			sl.shadow_enabled = false
			sl.position = xf * Vector3(0, 6.62, 1.65)
			sl.basis = Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, -PI * 0.5 + 0.18)
			root.add_child(sl)
			out.street_lights.append(sl)
		# Power line to the previous pole when it's close (same street run).
		if prev != Vector2.INF and prev.distance_to(p) < 42.0:
			var a := Vector3(prev.x, 8.55, prev.y)
			var b := Vector3(p.x, 8.55, p.y)
			var mi := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.012
			cm.bottom_radius = 0.012
			cm.height = a.distance_to(b)
			cm.radial_segments = 4
			cm.material = wire
			mi.mesh = cm
			mi.basis = Basis.looking_at(b - a, Vector3.UP) * Basis(Vector3.RIGHT, PI * 0.5)
			mi.position = (a + b) * 0.5
			root.add_child(mi)
		prev = p


static func _trees(t: Dictionary, root: Node3D) -> void:
	var bark := Mats.flat(Color(0.03, 0.022, 0.016), 1.0)
	var needles := Mats.flat(Color(0.012, 0.024, 0.016), 1.0)
	var leaves := Mats.flat(Color(0.02, 0.03, 0.016), 1.0)
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.12
	trunk.bottom_radius = 0.22
	trunk.height = 1.0
	trunk.radial_segments = 6
	trunk.material = bark
	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 1.0
	cone.height = 1.0
	cone.radial_segments = 8
	cone.material = needles
	var blob := SphereMesh.new()
	blob.radius = 1.0
	blob.height = 2.0
	blob.radial_segments = 10
	blob.rings = 6
	blob.material = leaves
	var trunks: Array[Transform3D] = []
	var cones: Array[Transform3D] = []
	var blobs: Array[Transform3D] = []
	var rng := RandomNumberGenerator.new()
	rng.seed = t.seed + 7
	for tree in t.trees:
		var p := Vector3(tree.pos.x, 0.0, tree.pos.y)
		var h: float = tree.h
		var yaw := rng.randf() * TAU
		if tree.kind == "pine":
			trunks.append(Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(1, h * 0.35, 1)), p + Vector3(0, h * 0.175, 0)))
			for k in 4:
				var f := float(k) / 4.0
				var r := lerpf(h * 0.22, h * 0.07, f)
				var ch := h * 0.32
				cones.append(Transform3D(Basis(Vector3.UP, yaw + k).scaled(Vector3(r, ch, r)), p + Vector3(0, h * (0.25 + f * 0.6) + ch * 0.5, 0)))
		else:
			trunks.append(Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(1.3, h * 0.55, 1.3)), p + Vector3(0, h * 0.275, 0)))
			for k in 3:
				var off := Vector3(rng.randf_range(-1.2, 1.2), h * rng.randf_range(0.6, 0.78), rng.randf_range(-1.2, 1.2))
				var r := h * rng.randf_range(0.22, 0.3)
				blobs.append(Transform3D(Basis(Vector3.UP, yaw).scaled(Vector3(r, r * 0.8, r)), p + off))
	for pair in [[trunk, trunks], [cone, cones], [blob, blobs]]:
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = pair[0]
		mm.instance_count = pair[1].size()
		for i in pair[1].size():
			mm.set_instance_transform(i, pair[1][i])
		var mmi := MultiMeshInstance3D.new()
		mmi.multimesh = mm
		root.add_child(mmi)

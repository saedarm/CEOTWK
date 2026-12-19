class_name Kit
extends RefCounted
## Model slots (BLENDER_GUIDE.md section 1).
##
## spawn("kit_wall_window_2", parent, xform) loads res://assets/models/kit/kit_wall_window_2.glb
## if it exists. Otherwise it builds a placeholder of the slot's exact size here, textured with
## the Poly Haven materials, so the town always works and art can drop in one piece at a time.
##
## Placeholder wall pieces use the kit's local frame: x 0..W to the right, y 0..3 up,
## outside face at z = 0 facing +Z, wall body in z -0.2..0.

const FOLDERS := {"kit_": "kit", "street_": "street", "prop_": "props", "loot_": "loot",
		"veh_": "vehicles", "char_": "chars", "w_": "weapons", "ship_": "ship"}

# Poly Haven models standing in for slots until Blender versions exist.
# keep: node names to keep from the glTF (others hidden); offset: move to the slot origin.
const POLYHAVEN := {
	"prop_trash_can": {"path": "res://assets/polyhaven/metal_trash_can/metal_trash_can_1k.gltf",
		"keep": ["metal_trash_can", "metal_trash_can_handle_left", "metal_trash_can_handle_right"],
		"offset": Vector3(-0.5, 0, 0)},
	"street_hydrant": {"path": "res://assets/polyhaven/fire_hydrant/fire_hydrant_1k.gltf",
		"keep": ["fire_hydrant_aged", "fire_hydrant_cap_01_aged", "fire_hydrant_cap_02_aged",
				"fire_hydrant_cap_03_aged", "fire_hydrant_chain_aged"],
		"offset": Vector3(-0.3, 0, 0)},
}

# Surface order in every placeholder wall mesh, so instances can override materials.
enum Surf { SIDING, TRIM, GLASS, DOOR, GARAGE }

static var _mesh_cache := {}
static var _logged := {}


static func folder(slot: String) -> String:
	for p in FOLDERS:
		if slot.begins_with(p):
			return FOLDERS[p]
	return "props"


static func model_path(slot: String) -> String:
	return "res://assets/models/%s/%s.glb" % [folder(slot), slot]


## Returns the node added to parent. Placeholders are MeshInstance3D (surfaces in Surf order).
static func spawn(slot: String, parent: Node, xform: Transform3D) -> Node3D:
	var node: Node3D
	var path := model_path(slot)
	if ResourceLoader.exists(path):
		node = (load(path) as PackedScene).instantiate()
		_log(slot, "loaded %s" % path)
	elif POLYHAVEN.has(slot) and ResourceLoader.exists(POLYHAVEN[slot].path):
		var src: Dictionary = POLYHAVEN[slot]
		var scene: Node3D = (load(src.path) as PackedScene).instantiate()
		for c in scene.get_children():
			if c is Node3D and not (c.name in src.keep):
				c.queue_free()
		node = Node3D.new()
		node.add_child(scene)
		scene.position = src.offset
		_log(slot, "Poly Haven stand-in %s" % src.path)
	else:
		var mi := MeshInstance3D.new()
		mi.mesh = placeholder(slot)
		node = mi
		_log(slot, "placeholder")
	node.name = slot
	node.transform = xform
	parent.add_child(node)
	return node


static func _log(slot: String, what: String) -> void:
	if not _logged.has(slot):
		_logged[slot] = true
		print("[ModelSwap] %s: %s" % [slot, what])


## Exact-size placeholder meshes, cached per slot.
static func placeholder(slot: String) -> Mesh:
	if _mesh_cache.has(slot):
		return _mesh_cache[slot]
	var b := MeshBuilder.new()
	match slot:
		"kit_wall_1":
			b.box(Surf.SIDING, Vector3(0, 0, -0.2), Vector3(1, 3, 0))
		"kit_wall_2":
			b.box(Surf.SIDING, Vector3(0, 0, -0.2), Vector3(2, 3, 0))
		"kit_wall_window_2":
			_wall_with_opening(b, 2.0, 0.55, 1.45, 0.9, 2.1)
			_frame(b, 0.55, 1.45, 0.9, 2.1, true)
			b.box(Surf.GLASS, Vector3(0.55, 0.9, -0.13), Vector3(1.45, 2.1, -0.11))
			b.box(Surf.TRIM, Vector3(0.98, 0.9, -0.11), Vector3(1.02, 2.1, -0.08))   # mullion
			b.box(Surf.TRIM, Vector3(0.55, 1.48, -0.11), Vector3(1.45, 1.52, -0.08))  # meeting rail
		"kit_wall_door_2":
			_wall_with_opening(b, 2.0, 0.55, 1.45, 0.0, 2.05)
			_frame(b, 0.55, 1.45, 0.0, 2.05, false)
			b.box(Surf.DOOR, Vector3(0.55, 0.0, -0.1), Vector3(1.45, 2.05, -0.05))
			b.box(Surf.TRIM, Vector3(1.3, 0.95, -0.05), Vector3(1.36, 1.01, 0.0))     # knob
			b.box(Surf.TRIM, Vector3(1.62, 1.85, 0.0), Vector3(1.78, 2.1, 0.12))      # porch light fixture
		"kit_wall_garage_3":
			_wall_with_opening(b, 3.0, 0.15, 2.85, 0.0, 2.15)
			_frame(b, 0.15, 2.85, 0.0, 2.15, false)
			b.box(Surf.GARAGE, Vector3(0.15, 0.0, -0.1), Vector3(2.85, 2.15, -0.06))
			for i in 3:
				var y := 0.54 * (i + 1)
				b.box(Surf.GARAGE, Vector3(0.15, y - 0.015, -0.06), Vector3(2.85, y + 0.015, -0.045))
		"kit_corner_out":
			b.box(Surf.TRIM, Vector3(-0.14, 0, -0.14), Vector3(0.02, 3, 0.02))
		"street_pole_light":
			_pole(b, true)
		"street_pole_plain":
			_pole(b, false)
		"street_mailbox":
			b.box(Surf.TRIM, Vector3(-0.05, 0, -0.05), Vector3(0.05, 1.0, 0.05))
			b.box(Surf.DOOR, Vector3(-0.12, 1.0, -0.25), Vector3(0.12, 1.22, 0.25))
		"prop_trash_can":
			b.cyl(Surf.TRIM, Vector3(0, 0, 0), 0.28, 0.9, 12)
		"street_hydrant":
			b.cyl(Surf.DOOR, Vector3(0, 0, 0), 0.12, 0.8, 10)
		"char_hunter":
			_hunter(b)
		"veh_cruiser":
			_cruiser(b)
		_:
			b.box(Surf.TRIM, Vector3(-0.5, 0, -0.5), Vector3(0.5, 1, 0.5))
	var mats := {
		Surf.SIDING: Mats.siding("beige_wall_001", Color.WHITE),
		Surf.TRIM: Mats.trim(),
		Surf.GLASS: Mats.glass_dark(),
		Surf.DOOR: Mats.flat(Color(0.3, 0.04, 0.03), 0.5),
		Surf.GARAGE: Mats.flat(Color(0.62, 0.62, 0.6), 0.65),
	}
	mats.merge(slot_mats(slot), true)
	var mesh := b.commit(mats)
	_mesh_cache[slot] = mesh
	return mesh


## Per-slot materials for placeholders that aren't houses (same Surf indices).
static func slot_mats(slot: String) -> Dictionary:
	match slot:
		"char_hunter":
			return {Surf.SIDING: Mats.hunter_hide(), Surf.TRIM: Mats.bone(),
					Surf.GLASS: Mats.glow(Color(1.0, 0.45, 0.1), 6.0)}
		"veh_cruiser":
			return {Surf.SIDING: Mats.flat(Color(0.02, 0.022, 0.025), 0.35, 0.6), Surf.TRIM: Mats.flat(Color(0.8, 0.8, 0.78), 0.4),
					Surf.DOOR: Mats.flat(Color(0.01, 0.01, 0.01), 0.9), Surf.GARAGE: Mats.flat(Color(0.15, 0.15, 0.17), 0.3)}
	return {}


## Hunter stand-in (BLENDER_GUIDE: char_hunter, 2.6 m). Faces +Z. Lanky, hunched, legs bent
## backwards, long arms with hooks, bone plates, no eyes: a vertical heat-pit slit (GLASS).
static func _hunter(b: MeshBuilder) -> void:
	for sx: float in [-1.0, 1.0]:
		var x := 0.15 * sx
		b.box(Surf.SIDING, Vector3(x - 0.07, 0, -0.05), Vector3(x + 0.07, 0.08, 0.26))          # foot
		b.box(Surf.SIDING, Vector3(x - 0.05, 0.06, -0.26), Vector3(x + 0.05, 0.72, -0.14))      # shin, swept back
		b.box(Surf.SIDING, Vector3(x - 0.07, 0.68, -0.24), Vector3(x + 0.07, 0.84, -0.04))      # hock
		b.box(Surf.SIDING, Vector3(x - 0.07, 0.8, -0.1), Vector3(x + 0.07, 1.3, 0.04))          # thigh
		var ax := 0.31 * sx
		b.box(Surf.SIDING, Vector3(ax - 0.045, 0.78, 0.0), Vector3(ax + 0.045, 2.06, 0.1))      # arm
		b.box(Surf.TRIM, Vector3(ax - 0.035, 0.5, 0.06), Vector3(ax + 0.035, 0.8, 0.18))        # hook
		b.box(Surf.TRIM, Vector3(0.19 * sx - 0.1, 2.04, -0.06), Vector3(0.19 * sx + 0.1, 2.15, 0.22))  # shoulder plate
	b.box(Surf.SIDING, Vector3(-0.22, 1.24, -0.14), Vector3(0.22, 1.44, 0.1))     # hips
	b.box(Surf.SIDING, Vector3(-0.2, 1.42, -0.08), Vector3(0.2, 2.12, 0.2))       # torso, hunched forward
	b.box(Surf.TRIM, Vector3(-0.16, 1.72, 0.2), Vector3(0.16, 2.06, 0.25))        # chest plate
	b.box(Surf.SIDING, Vector3(-0.06, 2.1, 0.1), Vector3(0.06, 2.3, 0.24))        # neck
	b.box(Surf.SIDING, Vector3(-0.12, 2.24, 0.1), Vector3(0.12, 2.6, 0.46))       # long head
	b.box(Surf.TRIM, Vector3(-0.13, 2.5, 0.08), Vector3(0.13, 2.62, 0.4))         # crown plate
	b.box(Surf.GLASS, Vector3(-0.018, 2.32, 0.46), Vector3(0.018, 2.54, 0.48))    # heat-pit slit


## Sheriff's cruiser stand-in (veh_cruiser). Faces +Z. Black and white, no markings.
static func _cruiser(b: MeshBuilder) -> void:
	for wx: float in [-0.86, 0.72]:
		for wz: float in [-1.5, 1.4]:
			b.box(Surf.DOOR, Vector3(wx, 0, wz - 0.34), Vector3(wx + 0.14, 0.66, wz + 0.34))
	b.box(Surf.SIDING, Vector3(-0.9, 0.32, -2.45), Vector3(0.9, 1.02, 2.45))      # body
	b.box(Surf.TRIM, Vector3(-0.91, 0.45, -0.95), Vector3(0.91, 0.96, 0.85))      # white doors
	b.box(Surf.SIDING, Vector3(-0.8, 1.02, -1.15), Vector3(0.8, 1.56, 0.7))       # cabin
	b.box(Surf.GLASS, Vector3(-0.81, 1.08, -1.05), Vector3(0.81, 1.5, 0.6))       # windows
	b.box(Surf.GARAGE, Vector3(-0.6, 1.56, -0.4), Vector3(0.6, 1.7, -0.1))        # light bar base


static func _wall_with_opening(b: MeshBuilder, w: float, x0: float, x1: float, y0: float, y1: float) -> void:
	b.box(Surf.SIDING, Vector3(0, 0, -0.2), Vector3(x0, 3, 0))
	b.box(Surf.SIDING, Vector3(x1, 0, -0.2), Vector3(w, 3, 0))
	if y0 > 0.0:
		b.box(Surf.SIDING, Vector3(x0, 0, -0.2), Vector3(x1, y0, 0))
	b.box(Surf.SIDING, Vector3(x0, y1, -0.2), Vector3(x1, 3, 0))


## Trim around an opening, standing 6 cm proud of the siding; windows get a sill.
static func _frame(b: MeshBuilder, x0: float, x1: float, y0: float, y1: float, sill: bool) -> void:
	var t := 0.09
	b.box(Surf.TRIM, Vector3(x0 - t, y0, 0), Vector3(x0, y1 + t, 0.06))
	b.box(Surf.TRIM, Vector3(x1, y0, 0), Vector3(x1 + t, y1 + t, 0.06))
	b.box(Surf.TRIM, Vector3(x0 - t, y1, 0), Vector3(x1 + t, y1 + t, 0.08))
	if sill:
		b.box(Surf.TRIM, Vector3(x0 - t - 0.04, y0 - 0.06, -0.12), Vector3(x1 + t + 0.04, y0, 0.12))
	# Reveal: the opening's inner faces, so the recess reads under a flashlight.
	b.box(Surf.TRIM, Vector3(x0, y0, -0.13), Vector3(x0 + 0.02, y1, 0))
	b.box(Surf.TRIM, Vector3(x1 - 0.02, y0, -0.13), Vector3(x1, y1, 0))
	b.box(Surf.TRIM, Vector3(x0, y1 - 0.02, -0.13), Vector3(x1, y1, 0))


static func _pole(b: MeshBuilder, lamp: bool) -> void:
	# Wooden utility pole, 9 m, crossarm at 8.4 m. Lamp arm points +Z (over the road).
	b.cyl(Surf.DOOR, Vector3.ZERO, 0.14, 9.0, 10)
	b.box(Surf.DOOR, Vector3(-1.2, 8.35, -0.06), Vector3(1.2, 8.5, 0.06))
	b.box(Surf.TRIM, Vector3(-0.15, 8.5, -0.04), Vector3(-0.1, 8.62, 0.04))
	b.box(Surf.TRIM, Vector3(0.1, 8.5, -0.04), Vector3(0.15, 8.62, 0.04))
	if lamp:
		b.box(Surf.TRIM, Vector3(-0.04, 6.85, 0.0), Vector3(0.04, 6.93, 1.5))
		b.box(Surf.TRIM, Vector3(-0.18, 6.7, 1.3), Vector3(0.18, 6.9, 2.0))
		b.box(Surf.GLASS, Vector3(-0.14, 6.68, 1.36), Vector3(0.14, 6.7, 1.94))


## Gable roof over a w x d footprint (centred on the origin, base at y = 0), ridge along X.
static func gable_roof(w: float, d: float, overhang := 0.4, pitch := 0.5) -> ArrayMesh:
	var key := "roof_%s_%s_%s" % [w, d, overhang]
	if _mesh_cache.has(key):
		return _mesh_cache[key]
	var b := MeshBuilder.new()
	var hw := w * 0.5 + overhang
	var hd := d * 0.5 + overhang
	var rise := (d * 0.5) * pitch
	var drop := overhang * pitch
	var th := 0.14
	# Two slopes as thin slabs (quads with thickness).
	for sgn in [-1.0, 1.0]:
		var eave := Vector3(0, -drop, sgn * hd)
		var ridge := Vector3(0, rise, 0)
		b.slab(Surf.SIDING, eave, ridge, hw, th)
	# Gable end triangles (siding), inset to the wall line.
	for sx in [-1.0, 1.0]:
		var x: float = sx * w * 0.5
		b.tri(Surf.TRIM, Vector3(x, 0, -d * 0.5), Vector3(x, 0, d * 0.5), Vector3(x, rise, 0), Vector3(sx, 0, 0))
	# Fascia / gutter along both eaves.
	for sz in [-1.0, 1.0]:
		var z: float = sz * hd
		b.box(Surf.GARAGE, Vector3(-hw, -drop - 0.18, min(z, z + sz * 0.12)), Vector3(hw, -drop, max(z, z + sz * 0.12)))
	var mesh := b.commit({Surf.SIDING: Mats.roof(), Surf.TRIM: Mats.trim(), Surf.GARAGE: Mats.flat(Color(0.8, 0.8, 0.78), 0.4)})
	_mesh_cache[key] = mesh
	return mesh


## Small helper that collects boxes, cylinders and triangles into one ArrayMesh, one surface per material key.
class MeshBuilder:
	var tools := {}

	func _st(k: int) -> SurfaceTool:
		if not tools.has(k):
			var st := SurfaceTool.new()
			st.begin(Mesh.PRIMITIVE_TRIANGLES)
			tools[k] = st
		return tools[k]

	func quad(k: int, a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3) -> void:
		var st := _st(k)
		var uvs := [Vector2(0, 1), Vector2(1, 1), Vector2(1, 0), Vector2(0, 0)]
		var vs := [a, b, c, d]
		for i in [0, 1, 2, 0, 2, 3]:
			st.set_normal(n)
			st.set_uv(uvs[i])
			st.add_vertex(vs[i])

	func tri(k: int, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> void:
		var st := _st(k)
		var order := [a, b, c] if (b - a).cross(c - a).dot(n) < 0 else [a, c, b]
		for v in order:
			st.set_normal(n)
			st.set_uv(Vector2(v.x, v.y))
			st.add_vertex(v)

	func box(k: int, lo: Vector3, hi: Vector3) -> void:
		var p := [Vector3(lo.x, lo.y, lo.z), Vector3(hi.x, lo.y, lo.z), Vector3(hi.x, hi.y, lo.z), Vector3(lo.x, hi.y, lo.z),
				Vector3(lo.x, lo.y, hi.z), Vector3(hi.x, lo.y, hi.z), Vector3(hi.x, hi.y, hi.z), Vector3(lo.x, hi.y, hi.z)]
		# Clockwise from outside (Godot front faces are clockwise).
		quad(k, p[5], p[4], p[7], p[6], Vector3(0, 0, 1))
		quad(k, p[0], p[1], p[2], p[3], Vector3(0, 0, -1))
		quad(k, p[1], p[5], p[6], p[2], Vector3(1, 0, 0))
		quad(k, p[4], p[0], p[3], p[7], Vector3(-1, 0, 0))
		quad(k, p[3], p[2], p[6], p[7], Vector3(0, 1, 0))
		quad(k, p[4], p[5], p[1], p[0], Vector3(0, -1, 0))

	func cyl(k: int, base: Vector3, r: float, h: float, seg: int) -> void:
		for i in seg:
			var a0 := TAU * i / seg
			var a1 := TAU * (i + 1) / seg
			var d0 := Vector3(cos(a0), 0, sin(a0))
			var d1 := Vector3(cos(a1), 0, sin(a1))
			var nm := ((d0 + d1) * 0.5).normalized()
			_face(k, base + d1 * r, base + d0 * r, base + d0 * r + Vector3(0, h, 0), base + d1 * r + Vector3(0, h, 0), nm)
			tri(k, base + Vector3(0, h, 0), base + d0 * r + Vector3(0, h, 0), base + d1 * r + Vector3(0, h, 0), Vector3.UP)

	## Thick sloped slab from an eave line to the ridge line, both spanning x in [-hw, hw].
	func slab(k: int, eave: Vector3, ridge: Vector3, hw: float, th: float) -> void:
		var up := (ridge - eave).cross(Vector3.RIGHT).normalized()
		if up.y < 0:
			up = -up
		var o := up * th
		var e0 := Vector3(-hw, eave.y, eave.z)
		var e1 := Vector3(hw, eave.y, eave.z)
		var r0 := Vector3(-hw, ridge.y, ridge.z)
		var r1 := Vector3(hw, ridge.y, ridge.z)
		_face(k, e0 + o, e1 + o, r1 + o, r0 + o, up)
		_face(k, e0, e1, r1, r0, -up)
		_face(k, e0, e1, e1 + o, e0 + o, (eave - ridge).normalized())

	## Quad whose winding is fixed to face n.
	func _face(k: int, a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3) -> void:
		if (b - a).cross(c - a).dot(n) > 0:
			quad(k, d, c, b, a, n)
		else:
			quad(k, a, b, c, d, n)

	func commit(mats: Dictionary) -> ArrayMesh:
		var mesh := ArrayMesh.new()
		var keys := tools.keys()
		keys.sort()
		# Keep surface index == Surf value where possible by filling gaps with tiny empty-safe surfaces.
		for k in range(0, (keys.max() if keys.size() > 0 else -1) + 1):
			var st: SurfaceTool = tools.get(k)
			if st == null:
				st = SurfaceTool.new()
				st.begin(Mesh.PRIMITIVE_TRIANGLES)
				for v in [Vector3.ZERO, Vector3(0, 0, 0.0001), Vector3(0.0001, 0, 0)]:
					st.set_normal(Vector3.UP)
					st.set_uv(Vector2.ZERO)
					st.add_vertex(v)
			st.generate_tangents()
			st.commit(mesh)
			mesh.surface_set_material(mesh.get_surface_count() - 1, mats.get(k, Mats.trim()))
		return mesh

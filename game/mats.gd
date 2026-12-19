class_name Mats
extends RefCounted
## Shared materials. Poly Haven texture sets (assets/textures/<id>/) are mapped with
## world-space triplanar projection at their real-world size, so boxes of any size tile
## correctly and neighbouring pieces line up with no UVs at all.

# Real-world size of one texture tile, in metres (from Poly Haven).
const TILE := {
	"asphalt_04": 4.04,
	"concrete_pavement_02": 1.8,
	"grass_ground": 2.51,
	"brown_planks_05": 1.0,
	"blue_painted_planks": 1.0,
	"beige_wall_001": 3.0,
	"asphalt_07": 2.5,
}

static var _cache := {}


static func pbr(id: String, tint := Color.WHITE, roughness := 1.0, key_extra := "") -> ORMMaterial3D:
	var key := "%s|%s|%s|%s" % [id, tint.to_html(), roughness, key_extra]
	if _cache.has(key):
		return _cache[key]
	var dir := "res://assets/textures/%s/" % id
	var res := "2k" if ResourceLoader.exists(dir + "%s_diff_2k.jpg" % id) else "1k"
	var m := ORMMaterial3D.new()
	m.albedo_texture = load(dir + "%s_diff_%s.jpg" % [id, res])
	m.albedo_color = tint
	m.orm_texture = load(dir + "%s_arm_%s.jpg" % [id, res])
	m.roughness = roughness
	m.normal_enabled = true
	m.normal_texture = load(dir + "%s_nor_gl_%s.jpg" % [id, res])
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_triplanar_sharpness = 8.0
	var s: float = 1.0 / TILE.get(id, 2.0)
	m.uv1_scale = Vector3(s, s, s)
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_cache[key] = m
	return m


static func flat(color: Color, roughness := 0.7, metallic := 0.0) -> StandardMaterial3D:
	var key := "flat|%s|%s|%s" % [color.to_html(), roughness, metallic]
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	m.metallic = metallic
	_cache[key] = m
	return m


static func glow(color: Color, energy: float, base := Color.BLACK) -> StandardMaterial3D:
	var key := "glow|%s|%s|%s" % [color.to_html(), energy, base.to_html()]
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = base
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = energy
	m.roughness = 0.15
	_cache[key] = m
	return m


# Named materials used by the placeholders and the town.
static func road() -> ORMMaterial3D:
	# Darker and wetter than the scan, like the Blender look-dev: lights reflect in it.
	return pbr("asphalt_04", Color(0.42, 0.42, 0.44), 0.42, "wet")

static func sidewalk() -> ORMMaterial3D:
	return pbr("concrete_pavement_02", Color(0.8, 0.8, 0.78))

static func lawn() -> ORMMaterial3D:
	return pbr("grass_ground", Color(0.75, 0.82, 0.7))

static func roof() -> ORMMaterial3D:
	return pbr("asphalt_07", Color(0.45, 0.42, 0.4))

static func siding(id: String, tint: Color) -> ORMMaterial3D:
	return pbr(id, tint)

static func trim() -> StandardMaterial3D:
	return flat(Color(0.72, 0.72, 0.7), 0.6)

static func glass_dark() -> StandardMaterial3D:
	return flat(Color(0.01, 0.012, 0.014), 0.05, 0.0)

static func glass_lit() -> StandardMaterial3D:
	return glow(Color(1.0, 0.62, 0.3), 1.6, Color(0.05, 0.04, 0.02))

static func glass_tv() -> StandardMaterial3D:
	return glow(Color(0.35, 0.5, 1.0), 1.2, Color(0.02, 0.03, 0.05))

static func hunter_hide() -> StandardMaterial3D:
	return flat(Color(0.13, 0.16, 0.13), 0.55, 0.1)

static func bone() -> StandardMaterial3D:
	return flat(Color(0.7, 0.67, 0.58), 0.45)

static func bush() -> StandardMaterial3D:
	return flat(Color(0.03, 0.06, 0.03), 0.95)

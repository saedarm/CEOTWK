class_name Hud
extends CanvasLayer
## In-run HUD, laid out like mockups/hud.png: objective top-left, beam bearing top-right,
## mothership calls on the right edge, powers bottom-right, results screen on extract.
## Palette #22 Ammo-8, Barlow Condensed.

const BG := Color("040C06")
const SURFACE := Color("1E3A29")
const PRIMARY := Color("89A257")
const ACCENT := Color("BEDC7F")
const TEXT := Color("EEFFCC")
const MUTED := Color("A6B99A")
const DANGER := Color("E0604A")
const SUCCESS := Color("6FCF7A")

var _display: FontFile
var _ui: FontFile
var objective: Label
var objective_sub: Label
var beam_label: Label
var beam_arrow: Label
var beam_box: PanelContainer
var bio_box: PanelContainer
var bio_label: Label
var bio_fill: ColorRect
var prompt: Label
var call_box: PanelContainer
var call_text: Label
var tint: ColorRect
var crosshair: Label
var results: Control
var marker: Label
var vignette: TextureRect
var cover: Label
var note_label: Label
var detect_box: VBoxContainer
var detect_fill: ColorRect
var _call_left := 0.0
var _note_left := 0.0


func _ready() -> void:
	_display = load("res://fonts/BarlowCondensed-Bold.ttf")
	_ui = load("res://fonts/BarlowCondensed-SemiBold.ttf")
	tint = ColorRect.new()
	tint.color = Color(0.45, 0.9, 0.3, 0.0)
	tint.set_anchors_preset(Control.PRESET_FULL_RECT)
	tint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(tint)
	# Red edges that close in as a hunter gets near.
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 0.66, 1.0])
	g.colors = PackedColorArray([Color(0.6, 0, 0.04, 0), Color(0.6, 0, 0.04, 0), Color(0.6, 0, 0.04, 0.85)])
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.fill = GradientTexture2D.FILL_RADIAL
	gt.fill_from = Vector2(0.5, 0.5)
	gt.fill_to = Vector2(1.0, 0.5)
	gt.width = 256
	gt.height = 256
	vignette = TextureRect.new()
	vignette.texture = gt
	vignette.stretch_mode = TextureRect.STRETCH_SCALE
	vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vignette.modulate.a = 0.0
	add_child(vignette)

	var tl := _panel(Vector2(48, 32))
	var v := VBoxContainer.new()
	tl.add_child(v)
	objective = _label("", _display, 30, TEXT)
	objective_sub = _label("", _ui, 20, MUTED)
	v.add_child(objective)
	v.add_child(objective_sub)

	beam_box = _panel(Vector2.ZERO)
	_pin_right(beam_box, 32)
	var h := HBoxContainer.new()
	beam_box.add_child(h)
	beam_arrow = _label("▲", _display, 30, ACCENT)
	beam_arrow.pivot_offset = Vector2(10, 18)
	beam_label = _label("", _display, 34, TEXT)
	h.add_child(beam_arrow)
	h.add_child(beam_label)
	beam_box.visible = false

	call_box = _panel(Vector2.ZERO)
	_pin_right(call_box, 130)
	call_box.custom_minimum_size = Vector2(420, 0)
	var cv := VBoxContainer.new()
	call_box.add_child(cv)
	cv.add_child(_label("◉  MOTHERSHIP CALLING", _ui, 18, ACCENT))
	call_text = _label("", _ui, 22, TEXT)
	call_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	call_text.custom_minimum_size = Vector2(380, 0)
	cv.add_child(call_text)
	call_box.visible = false

	bio_box = _panel(Vector2.ZERO)
	_pin_right(bio_box, 40, true)
	var bv := VBoxContainer.new()
	bio_box.add_child(bv)
	bio_label = _label("Q  BIO-SIGHT", _ui, 20, TEXT)
	bv.add_child(bio_label)
	var track := ColorRect.new()
	track.color = Color(BG, 0.7)
	track.custom_minimum_size = Vector2(180, 8)
	bv.add_child(track)
	bio_fill = ColorRect.new()
	bio_fill.color = ACCENT
	bio_fill.size = Vector2(180, 8)
	track.add_child(bio_fill)

	prompt = _label("", _ui, 24, TEXT)
	prompt.anchor_left = 0.5
	prompt.anchor_right = 0.5
	prompt.anchor_top = 0.5
	prompt.anchor_bottom = 0.5
	prompt.offset_left = -300
	prompt.offset_right = 300
	prompt.offset_top = 70
	prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(prompt)

	marker = _label("", _display, 26, DANGER)
	marker.add_theme_color_override("font_outline_color", Color(BG, 0.9))
	marker.add_theme_constant_override("outline_size", 6)
	marker.visible = false
	add_child(marker)

	note_label = _centre_label(_ui, 24, ACCENT, 112)
	cover = _centre_label(_display, 26, SUCCESS, 150)
	cover.text = "IN COVER"
	cover.visible = false

	detect_box = VBoxContainer.new()
	detect_box.anchor_left = 0.5
	detect_box.anchor_right = 0.5
	detect_box.offset_left = -140
	detect_box.offset_right = 140
	detect_box.offset_top = 120
	detect_box.visible = false
	add_child(detect_box)
	var dl := _label("SPOTLIGHT ON YOU", _display, 24, DANGER)
	dl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	detect_box.add_child(dl)
	var dtrack := ColorRect.new()
	dtrack.color = Color(BG, 0.7)
	dtrack.custom_minimum_size = Vector2(280, 10)
	detect_box.add_child(dtrack)
	detect_fill = ColorRect.new()
	detect_fill.color = DANGER
	detect_fill.size = Vector2(0, 10)
	dtrack.add_child(detect_fill)

	crosshair = _label("+", _ui, 22, Color(TEXT, 0.8))
	crosshair.anchor_left = 0.5
	crosshair.anchor_right = 0.5
	crosshair.anchor_top = 0.5
	crosshair.anchor_bottom = 0.5
	crosshair.offset_left = -6
	crosshair.offset_top = -15
	add_child(crosshair)


## Pin a control to the top-right / bottom-right with a margin, growing toward the screen centre.
func _pin_right(c: Control, top: float, bottom := false) -> void:
	c.anchor_left = 1.0
	c.anchor_right = 1.0
	c.offset_left = -48.0
	c.offset_right = -48.0
	c.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	if bottom:
		c.anchor_top = 1.0
		c.anchor_bottom = 1.0
		c.offset_top = -top
		c.offset_bottom = -top
		c.grow_vertical = Control.GROW_DIRECTION_BEGIN
	else:
		c.offset_top = top
		c.offset_bottom = top


func _panel(pos: Vector2) -> PanelContainer:
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(SURFACE, 0.62)
	sb.content_margin_left = 20
	sb.content_margin_right = 20
	sb.content_margin_top = 12
	sb.content_margin_bottom = 12
	p.add_theme_stylebox_override("panel", sb)
	p.position = pos
	add_child(p)
	return p


func _label(text: String, font: Font, size: int, color: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.6))
	return l


func set_objective(title: String, sub: String) -> void:
	objective.text = title.to_upper()
	objective_sub.text = sub


func set_bio(active: bool, cooldown: float, cooldown_max: float, left: float, dur: float) -> void:
	if active:
		bio_label.text = "BIO-SIGHT  %.0f s" % ceilf(left)
		bio_label.add_theme_color_override("font_color", ACCENT)
		bio_fill.size.x = 180.0 * left / dur
		bio_fill.color = ACCENT
	elif cooldown > 0.0:
		bio_label.text = "Q  BIO-SIGHT  %.0f s" % ceilf(cooldown)
		bio_label.add_theme_color_override("font_color", MUTED)
		bio_fill.size.x = 180.0 * (1.0 - cooldown / cooldown_max)
		bio_fill.color = Color(MUTED, 0.6)
	else:
		bio_label.text = "Q  BIO-SIGHT  READY"
		bio_label.add_theme_color_override("font_color", TEXT)
		bio_fill.size.x = 180.0
		bio_fill.color = ACCENT
	tint.color.a = lerpf(tint.color.a, 0.1 if active else 0.0, 0.15)


func set_beam(show: bool, dist: float, bearing: float, ready: bool, charge: float) -> void:
	beam_box.visible = show
	if not show:
		return
	beam_arrow.rotation = bearing
	beam_label.text = "%d m" % int(dist) if ready else "%d m  ·  charging %d s" % [int(dist), int(ceilf(charge))]
	beam_label.add_theme_color_override("font_color", SUCCESS if ready else TEXT)


## Target marker during Bio-sight: name and distance over their screen position.
func mark(show: bool, screen: Vector2, text: String) -> void:
	marker.visible = show
	if show:
		marker.text = text
		marker.reset_size()
		marker.position = screen - Vector2(marker.size.x * 0.5, marker.size.y)


## A label centred horizontally, `from_bottom` px above the bottom edge.
func _centre_label(font: Font, size: int, color: Color, from_bottom: float) -> Label:
	var l := _label("", font, size, color)
	l.anchor_left = 0.5
	l.anchor_right = 0.5
	l.anchor_top = 1.0
	l.anchor_bottom = 1.0
	l.offset_left = -400
	l.offset_right = 400
	l.offset_top = -from_bottom
	l.offset_bottom = -from_bottom
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.add_theme_color_override("font_outline_color", Color(BG, 0.9))
	l.add_theme_constant_override("outline_size", 6)
	add_child(l)
	return l


func set_danger(v: float) -> void:
	vignette.modulate.a = clampf(v, 0.0, 1.0)


func set_cover(on: bool) -> void:
	cover.visible = on


func set_detect(v: float) -> void:
	detect_box.visible = v > 0.02
	detect_fill.size.x = 280.0 * clampf(v, 0.0, 1.0)


## Short line near the bottom (instincts, warnings).
func note(text: String, secs := 3.5, color := ACCENT) -> void:
	note_label.text = text
	note_label.add_theme_color_override("font_color", color)
	note_label.visible = true
	_note_left = secs


func set_prompt(text: String) -> void:
	prompt.text = text


func phone(text: String, secs := 7.0) -> void:
	call_text.text = "\"%s\"" % text
	call_box.visible = true
	_call_left = secs


func _process(dt: float) -> void:
	if _note_left > 0.0:
		_note_left -= dt
		if _note_left <= 0.0:
			note_label.visible = false
	if _call_left > 0.0:
		_call_left -= dt
		if _call_left <= 0.0:
			call_box.visible = false


func show_results(town_name: String, abductee: String, secs: float) -> void:
	_end_screen("EXTRACTED", SUCCESS, town_name, secs, ["Abductee   %s" % abductee, "Brought home in one piece. Mostly."])


func show_caught(town_name: String, abductee: String, secs: float, by: String) -> void:
	_end_screen("CAUGHT", DANGER, town_name, secs, ["A %s caught your scent." % by,
			"%s got away. Nothing came home." % abductee.get_slice(",", 0) if abductee != "" else "Nothing came home."])


func _end_screen(title: String, color: Color, town_name: String, secs: float, lines: Array) -> void:
	for c in get_children():
		if c != tint and c != vignette:
			c.visible = false
	tint.color = Color(BG, 0.72)
	results = Control.new()
	results.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(results)
	var v := VBoxContainer.new()
	v.position = Vector2(96, 96)
	results.add_child(v)
	v.add_child(_label(title, _display, 120, color))
	v.add_child(_label("%s  ·  %d:%02d" % [town_name.to_upper(), int(secs) / 60, int(secs) % 60], _ui, 30, MUTED))
	var gap := Control.new()
	gap.custom_minimum_size = Vector2(0, 40)
	v.add_child(gap)
	v.add_child(_label(lines[0], _ui, 30, TEXT))
	v.add_child(_label(lines[1], _ui, 26, MUTED))
	var gap2 := Control.new()
	gap2.custom_minimum_size = Vector2(0, 60)
	v.add_child(gap2)
	v.add_child(_label("R   NEW TOWN          ESC   QUIT", _display, 32, ACCENT))

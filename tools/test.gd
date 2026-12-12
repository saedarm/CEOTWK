extends SceneTree
## Headless checks:  godot --headless --path . --script res://tools/test.gd
## Exits 0 when everything passes.

var failures := 0


func check(ok: bool, what: String) -> void:
	if ok:
		print("  ok   ", what)
	else:
		failures += 1
		print("  FAIL ", what)


func _init() -> void:
	print("town_gen")
	var a := TownGen.generate(42)
	var b := TownGen.generate(42)
	var c := TownGen.generate(43)
	check(var_to_str(a) == var_to_str(b), "same seed gives the same town")
	check(var_to_str(a) != var_to_str(c), "different seeds give different towns")

	for seed in [1, 42, 777, 9001, 123456]:
		var t := TownGen.generate(seed)
		var houses := []
		var bad_bounds := 0
		var bad_front := 0
		var bad_grid := 0
		for lot in t.lots:
			if lot.house == null:
				continue
			var h: Dictionary = lot.house
			var fp := TownGen.footprint(h)
			houses.append(fp)
			if not lot.rect.grow(0.01).encloses(fp):
				bad_bounds += 1
			if int(h.width) % 2 != 0 or int(h.depth) % 2 != 0:
				bad_grid += 1
			# Front wall must face the lot's street edge, SETBACK metres in.
			var front_z: float = fp.end.y if lot.faces_south else fp.position.y
			var edge_z: float = lot.rect.end.y if lot.faces_south else lot.rect.position.y
			if absf(absf(edge_z - front_z) - TownGen.SETBACK) > 0.01:
				bad_front += 1
		var overlaps := 0
		for i in houses.size():
			for j in range(i + 1, houses.size()):
				if houses[i].grow(-0.01).intersects(houses[j].grow(-0.01)):
					overlaps += 1
		check(houses.size() >= 20, "seed %d: %d houses (>= 20)" % [seed, houses.size()])
		check(bad_bounds == 0, "seed %d: every house inside its lot" % seed)
		check(overlaps == 0, "seed %d: no houses overlap" % seed)
		check(bad_front == 0, "seed %d: every house fronts its street at the setback" % seed)
		check(bad_grid == 0, "seed %d: house sizes on the 2 m kit grid" % seed)
		check(t.target_lot >= 0 and t.lots[t.target_lot].house != null, "seed %d: target is an occupied lot" % seed)
		var sp := Vector2(t.spawn.x, t.spawn.z)
		var on_street := false
		for s in t.streets:
			var d := Geometry2D.get_closest_point_to_segment(sp, s.a, s.b).distance_to(sp)
			if d <= TownGen.STREET * 0.5:
				on_street = true
		check(on_street, "seed %d: player spawns on a street tile" % seed)
		check(t.poles.size() >= 10, "seed %d: %d streetlight poles" % [seed, t.poles.size()])

	print("run_rules")
	var town := TownGen.generate(42)
	var r := RunRules.new()
	r.start(town)
	var tgt: Vector2 = town.lots[town.target_lot].rect.get_center()
	check(not r.try_grab(tgt + Vector2(10, 0), tgt), "can't grab from 10 m")
	check(not r.try_call(tgt), "can't call the ship before grabbing")
	check(r.try_bio() and r.bio_active(), "Bio-sight turns on")
	r.tick(RunRules.BIO_DURATION + 0.1)
	check(not r.bio_active(), "Bio-sight wears off after %ds" % RunRules.BIO_DURATION)
	check(not r.try_bio(), "Bio-sight is on cooldown")
	r.tick(RunRules.BIO_COOLDOWN)
	check(r.try_bio(), "Bio-sight is ready again after the cooldown")
	check(r.try_grab(tgt + Vector2(2, 0), tgt) and r.phase == RunRules.Phase.CARRY, "grab from 2 m")
	check(r.speed_mul() < 1.0, "carrying slows you down")
	check(r.try_call(tgt) and r.beams.size() == RunRules.BEAM_COUNT, "calling the ship lights %d beams" % RunRules.BEAM_COUNT)
	var far := true
	for bm in r.beams:
		far = far and bm.distance_to(tgt) >= RunRules.BEAM_MIN_DIST
	check(far, "every beam is at least %d m from where you called" % RunRules.BEAM_MIN_DIST)
	check(r.beams[0].distance_to(r.beams[1]) > 40.0, "the two beams are far apart (%.0f m)" % r.beams[0].distance_to(r.beams[1]))
	check(not r.check_extract(r.beams[0]), "can't extract while the beams charge")
	r.tick(RunRules.BEAM_CHARGE)
	check(not r.check_extract(r.beams[0] + Vector2(10, 0)), "can't extract 10 m from a beam")
	check(r.check_extract(r.beams[0] + Vector2(1, 0)) and r.phase == RunRules.Phase.EXTRACTED, "extract inside a charged beam")
	var r2 := RunRules.new()
	r2.start(town)
	r2.try_grab(tgt, tgt)
	r2.try_call(tgt)
	check(r2.beams == r.beams, "same seed and call spot give the same beams")

	print("kit")
	var root := Node3D.new()
	for slot in ["kit_wall_2", "kit_wall_window_2", "kit_wall_door_2", "kit_wall_garage_3", "kit_wall_1"]:
		var n := Kit.spawn(slot, root, Transform3D.IDENTITY)
		var want := Vector3(float(slot.right(1)), 3.0, 0.2)
		var aabb: AABB = (n as MeshInstance3D).mesh.get_aabb()
		# Siding body is exactly W x 3 x 0.2; trim may stick out a few cm in front.
		check(absf(aabb.size.x - want.x) < 0.2 and absf(aabb.size.y - 3.0) < 0.15 and aabb.position.z <= -0.199,
				"%s placeholder is %.2f x %.2f (want %.0f x 3)" % [slot, aabb.size.x, aabb.size.y, want.x])
	root.free()

	print("%s" % ("ALL PASSED" if failures == 0 else "%d FAILED" % failures))
	quit(0 if failures == 0 else 1)

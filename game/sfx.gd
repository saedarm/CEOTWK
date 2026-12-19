class_name Sfx
extends RefCounted
## Placeholder sounds synthesized in code (cached), so the danger layer has audio before real
## recordings exist. Shapes follow the Tesana build's audio.ts. Swap any of them for a file
## later by loading it where it's used.

const RATE := 22050

static var _cache := {}


static func _wav(s: PackedFloat32Array, loop := false) -> AudioStreamWAV:
	var data := PackedByteArray()
	data.resize(s.size() * 2)
	for i in s.size():
		data.encode_s16(i * 2, int(clampf(s[i], -1.0, 1.0) * 32000.0))
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	w.stereo = false
	w.data = data
	if loop:
		w.loop_mode = AudioStreamWAV.LOOP_FORWARD
		w.loop_end = s.size()
	return w


static func _cached(key: String, make: Callable) -> AudioStreamWAV:
	if not _cache.has(key):
		_cache[key] = make.call()
	return _cache[key]


## Heartbeat thump: a falling low sine.
static func thump() -> AudioStreamWAV:
	return _cached("thump", func():
		var n := int(RATE * 0.22)
		var s := PackedFloat32Array()
		s.resize(n)
		var ph := 0.0
		for i in n:
			var t := float(i) / n
			ph += TAU * lerpf(70.0, 38.0, t) / RATE
			s[i] = sin(ph) * exp(-t * 5.0) * minf(1.0, i / 60.0) * 0.9
		return _wav(s))


## Hunter growl: rough low saw with a fast flutter and some breath.
static func growl() -> AudioStreamWAV:
	return _cached("growl", func():
		var n := int(RATE * 0.8)
		var s := PackedFloat32Array()
		s.resize(n)
		var ph := 0.0
		var lp := 0.0
		for i in n:
			var t := float(i) / n
			ph += lerpf(72.0, 52.0, t) / RATE
			var saw := fmod(ph, 1.0) * 2.0 - 1.0
			var x := saw * (0.6 + 0.4 * sin(TAU * 18.0 * i / RATE)) + randf_range(-0.3, 0.3)
			lp += (x - lp) * 0.08
			s[i] = lp * sin(PI * t) * 1.4
		return _wav(s))


## Sprinter shriek: a rising saw scream with hiss.
static func shriek() -> AudioStreamWAV:
	return _cached("shriek", func():
		var n := int(RATE * 0.6)
		var s := PackedFloat32Array()
		s.resize(n)
		var ph := 0.0
		for i in n:
			var t := float(i) / n
			ph += lerpf(1100.0, 2700.0, t * t) / RATE
			var saw := fmod(ph, 1.0) * 2.0 - 1.0
			s[i] = (saw * 0.45 + randf_range(-0.25, 0.25)) * minf(1.0, t * 20.0) * (1.0 - t) * 0.8
		return _wav(s))


## Creeper lunge / climber landing: a short noise whoosh.
static func whoosh() -> AudioStreamWAV:
	return _cached("whoosh", func():
		var n := int(RATE * 0.3)
		var s := PackedFloat32Array()
		s.resize(n)
		var lp := 0.0
		for i in n:
			var t := float(i) / n
			lp += (randf_range(-1.0, 1.0) - lp) * 0.25
			s[i] = lp * sin(PI * t) * 1.2
		return _wav(s))


## Police radio alert: three high-low square beeps.
static func alert() -> AudioStreamWAV:
	return _cached("alert", func():
		var s := PackedFloat32Array()
		for k in 6:
			var f := 880.0 if k % 2 == 0 else 660.0
			var n := int(RATE * 0.1)
			for i in n:
				s.append((0.22 if fmod(i * f / RATE, 1.0) < 0.5 else -0.22) * minf(1.0, (n - i) / 200.0))
		return _wav(s))


## Siren wail, loops (1.6 s up and down).
static func siren() -> AudioStreamWAV:
	return _cached("siren", func():
		var n := int(RATE * 1.6)
		var s := PackedFloat32Array()
		s.resize(n)
		var ph := 0.0
		for i in n:
			var t := float(i) / n
			ph += (650.0 + 500.0 * sin(PI * t)) / RATE
			var tri := absf(fmod(ph, 1.0) * 4.0 - 2.0) - 1.0
			s[i] = tri * 0.5
		return _wav(s, true))

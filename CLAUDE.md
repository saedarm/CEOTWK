# Close Encounters of the Worst Kind

Godot 4.8 (Forward+), GDScript, Windows desktop. Design: `intent.md`, `plan.md`. Art: `BLENDER_GUIDE.md`.

## Commands
- Import (after adding assets): `godot --headless --path . --import`
- Test: `godot --headless --path . --script res://tools/test.gd` (exits 0 when all pass)
- Run: `godot --path . -- --seed 42` (Windows: `Play Close Encounters.bat --seed 42`)
- Screenshot: `godot --path . -- --seed 42 --shot shots/x.png 6` (add `--low` without a GPU; on Linux wrap in `xvfb-run -a` with `--rendering-driver vulkan`)
- Assets: `python tools/fetch_polyhaven.py`

## Conventions
- Rules/layout code in `game/` is plain data, no nodes, so `tools/test.gd` can run it headless.
- Every model goes through `Kit.spawn(slot, parent, xform)`. A missing .glb falls back to an exact-size placeholder. Slot names and sizes are in BLENDER_GUIDE.md section 2.
- Materials come from `Mats` (Poly Haven sets, world-space triplanar at real size). No colour literals for surfaces elsewhere.
- Town coordinates: X east, Z south, Y up, metres. Houses face +Z locally.
- Keep the structure lean: no addons, no C#, no extra projects.

## Things to not do
- Don't add the Poly Haven fir_tree_01 glTF (480 MB). Trees come from Blender.
- Don't use LightmapGI/VoxelGI: the town is generated per run, so lighting must be real-time (SDFGI).
- Always run Godot with `timeout`: a script parse error leaves `--script` runs hanging.
- After adding a new `class_name` script, run the import before the tests, or the class isn't found.
- Don't name a static helper `_get`, `_set` or `_init` in a RefCounted script: they clash with Object's virtuals and the class fails to load.
- `--shot` needs a renderer (xvfb); for headless behaviour checks use `--fixed-fps 60 --quit-after N` with `--log`.
- Don't position Control nodes with `position` after an anchor preset; set anchors and offsets (see `Hud._pin_right`).

## Verifying your work
Run the import and the tests before saying a task is done, and paste the output.
For visual changes, take `--shot` screenshots and look at them.
If a test fails, fix the code, not the test.

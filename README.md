# Close Encounters of the Worst Kind

First-person, near-horror alien abduction extraction game for Windows, built in Godot 4.8. You play an alien dropped into a generated small town at night. Find your target with Bio-sight, grab them, call the mothership, then survive hunters and police long enough to reach an extraction beam. Extract and you keep everything; die and you keep only what's in your Specimen Pouch. Loot upgrades the mothership's decks between runs (Arc Raiders-style).

## Status: the core loop works

**Find, grab, call, extract.** You spawn with a name and a town: *Find Deb, 40, somewhere in Kettering Pines.*
- **Q Bio-sight** (6 s, 20 s cooldown): the screen tints, every person glows through walls and fog (the target red, neighbours orange), and the target's name and distance float over them.
- The target and five neighbours are out in their front yards. Get within 5 m, or put your flashlight on them from 14 m, and they run for their front door. Make it inside and they stay in for 18 s. They run slower than you sprint.
- **E grab** within 3 m: they float beside you in a green tractor bubble, flailing. You move 25% slower.
- **C call the mothership:** a phone call from the ship, then two saucers arrive over spots at least 70 m away and far apart. Their beams charge for 20 s; the HUD points to the nearest one.
- Walk into a charged beam: **EXTRACTED**, with your time. **R** for a new town.

| | |
|---|---|
| ![carry](screenshots/loop_carry.png) | ![beam](screenshots/loop_beam.png) |

No enemies yet, so you can't lose. Hunters and cops are next.

### The town (Milestone 0)

- A new town from a seed every run: 3 × 2 blocks, 36 lots, about 30 houses, streets with names, a ring of woods.
- Houses assembled from the modular kit slots in `BLENDER_GUIDE.md` (2 m wall, window, door and garage pieces, gable roofs, attached garages, porches, driveways, walks). Each piece is an exact-size placeholder until its Blender .glb exists.
- Poly Haven scanned materials on everything: wet asphalt, concrete sidewalks, grass, three sidings, shingles; Poly Haven trash cans and hydrants.
- Night lighting matched to the Blender look-dev: moonlit HDRI sky, volumetric fog, sodium streetlights on wooden poles with power lines, lit windows, flickering TVs, porch lights, SDFGI bounce light, SSAO/SSIL/SSR, AgX tonemapping.
- The mothership hovering over the woods with a green beam lighting the fog.
- First-person walking with a hand-held flashlight that sways and cuts through the fog.

| | |
|---|---|
| ![spawn](screenshots/m0_spawn.png) | ![house](screenshots/m0_house.png) |
| ![saucer](screenshots/m0_saucer.png) | ![look-dev](mockups/lookdev-street.png) |

The screenshots were rendered on a CPU (software Vulkan) with `--low`. On a real GPU the game runs with SDFGI and SSIL on and looks better.

## Running it

1. Install Godot 4.8 or later (standard build, not .NET): https://godotengine.org/download/windows/
2. Double-click `Play Close Encounters.bat`. It finds Godot on your PATH, in this folder, in Downloads or on the Desktop, or uses the `GODOT` environment variable.
3. Or open the folder in the Godot editor and press F5.

The first launch imports the textures, which takes a minute.

| Key | Does |
|---|---|
| W A S D | move |
| Mouse | look |
| Shift | sprint |
| Space | jump |
| F | flashlight on/off |
| Q | Bio-sight |
| E | grab the target |
| C | call the mothership |
| R | new town (after extracting) |
| Esc | free the mouse (click to grab it again); quit on the results screen |

Debug flags go after `--`, e.g. `Play Close Encounters.bat --seed 42` or `godot --path . -- --seed 42 --shot shots/x.png 6`:

| Flag | Does |
|---|---|
| `--seed N` | town seed (random if left out) |
| `--shot FILE SECONDS` | save a screenshot after SECONDS and quit |
| `--pos X,Z,YAW,PITCH` | start somewhere else (metres, degrees) |
| `--autoplay` | walk forward on its own |
| `--viewer SLOT` | show one model slot under the night lighting (for checking Blender exports) |
| `--low` | no SDFGI/SSIL, for slow machines |
| `--noflash` | start with the flashlight off |
| `--state carry\|called\|ready` | skip ahead: target grabbed / ship called / beams charged |
| `--bio` | start with Bio-sight on |

## Tests

```
godot --headless --path . --script res://tools/test.gd
```

Checks the run rules (Bio-sight timing and cooldown, grab range, can't call before grabbing, beams far from you and from each other, can't extract while beams charge or from outside one, same seed gives the same beams), and that the same seed gives the same town, houses stay inside their lots and don't overlap, every house faces its street at the setback, sizes sit on the 2 m kit grid, the target is an occupied house, the player spawns on a street, and each wall placeholder is its exact kit size. Last run: ALL PASSED.

## Project layout

| Path | What it is |
|---|---|
| `game/town_gen.gd` | Seed → town layout (plain data, no nodes) |
| `game/kit.gd` | Model slots: loads `assets/models/<folder>/<slot>.glb` if present, else a Poly Haven stand-in, else an exact-size placeholder |
| `game/mats.gd` | Shared materials from the Poly Haven texture sets (world-space triplanar at real size) |
| `scenes/main.gd` | Entry scene: lighting, saucer, debug flags, screenshots |
| `scenes/town_build.gd` | Layout → nodes: ground, streets, houses from kit pieces, poles, props, trees |
| `game/run_rules.gd` | One run's rules as plain data: phases, Bio-sight, grab, call, beams, extract |
| `scenes/player.gd` | First-person controller and flashlight |
| `scenes/townie.gd` | Townspeople: wander the front yard, notice you, run inside; the target floats in the bubble |
| `scenes/hud.gd` | HUD per `mockups/hud.png`: objective, beam bearing, phone calls, Bio-sight, results |
| `tools/test.gd` | Headless tests |
| `tools/fetch_polyhaven.py` | Downloads the Poly Haven textures, HDRI and models into `assets/` |
| `assets/` | Textures, HDRI, Poly Haven models; Blender models go in `assets/models/<folder>/` |
| `intent.md`, `plan.md` | The idea and the build plan |
| `BLENDER_GUIDE.md` | How every model gets built and dropped in (slot names, sizes, budgets, order) |
| `mockups/` | Menu/HUD mockups and the Blender look-dev render |
| `CREDITS.md` | Asset credits (all CC0) |

## Next

- Milestone 1 art (`BLENDER_GUIDE.md` section 6, items 1–5): real `kit_wall_2` and `kit_wall_window_2` first. Export to `assets/models/kit/`, run the game, and they replace the placeholders everywhere.
- plan.md step 6: alien hunters and cops, hiding, and dying (so the Specimen Pouch matters).
- plan.md step 5: loot in houses, the economy, the pouch and saving.

## Not in this version

Enemies, loot, weapons, the hub and menus, sound, house interiors, animated characters (townies are capsules), and a Windows export build.

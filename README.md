# Close Encounters of the Worst Kind

First-person, near-horror alien abduction extraction game for Windows, built in Godot 4.8. You play an alien dropped into a generated small town at night. Find your target with Bio-sight, grab them, call the mothership, then survive hunters and police long enough to reach an extraction beam. Extract and you keep everything; die and you keep only what's in your Specimen Pouch. Loot upgrades the mothership's decks between runs (Arc Raiders-style).

## Status: the core loop plus the danger after the call

**Find, grab, call, extract.** You spawn with a name and a town: *Find Deb, 40, somewhere in Kettering Pines.*
- **Q Bio-sight** (6 s, 20 s cooldown): the screen tints, every person glows through walls and fog (the target red, neighbours orange), and the target's name and distance float over them.
- The target and five neighbours are out in their front yards. Get within 5 m, or put your flashlight on them from 14 m, and they run for their front door. Make it inside and they stay in for 18 s. They run slower than you sprint.
- **E grab** within 3 m: they float beside you in a green tractor bubble, flailing. You move 25% slower.
- **C call the mothership:** the Commander comes over the radio (voiced lines from the Tesana build), then two saucers arrive over spots at least 70 m away and far apart. Their beams charge for 20 s; the HUD points to the nearest one.
- Walk into a charged beam: **EXTRACTED**, with your time. **R** for a new town.

| | |
|---|---|
| ![carry](screenshots/loop_carry.png) | ![beam](screenshots/loop_beam.png) |

**After the call, you can lose.** (Behaviour and numbers ported from the Tesana browser build in `reference/tesana/`; speeds scaled to this game's player.)
- **Your scent.** Every 1.1 m you move leaves a crumb; crumbs fade after 46 s. Hunters walk the trail toward you.
- **Hunters** (2.6 m, eyeless, a glowing heat-pit slit): two arrive at the call, then one every 22 s, four at most. Each enters on your trail out of sight, or out of the woods near where the trail starts. They chase on sight (24 m, clear line), lose you after 2.2 s out of sight, then go back to the trail or search. Four kinds: **tracker**; **sprinter** (shrieks, then bursts at 7.1 m/s); **creeper** (no sound, no glow, lunges from 8 m); **climber** (jumps what blocks it). They're slightly faster than you sprint with the abductee, so you lose them by breaking their line of sight and hiding, not by running.
- **Bushes.** Shrubs along every house front and in empty lots. Inside one: "IN COVER", hunters can't see you from further than 2.4 m, and if you sit still for 2.5 s your whole trail goes cold.
- **Cops.** Two cruisers appear at the far corners, drive the grid with sirens, and sweep a roof spotlight. Stay in the light for 1 s and you're **spotted**: every hunter rushes to that spot. Bushes and anything solid block the light.
- **Dread.** A heartbeat and red screen edges that grow as the nearest hunter closes in (creepers only register inside 11 m).
- **Caught** within 1.5 m (1.0 m if you're in a bush): the camera drops, **CAUGHT**, nothing comes home. **R** for a new town.

| | | |
|---|---|---|
| ![hunter](screenshots/danger_hunter.png) | ![cop](screenshots/danger_cop.png) | ![caught](screenshots/danger_caught.png) |

The hunter and cruiser are stand-ins (`char_hunter`, `veh_cruiser` slots); Blender models drop in over them. Sounds other than the voice lines are synthesized placeholders (`game/sfx.gd`).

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
| R | new town (after the run ends) |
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
| `--state carry\|called\|ready\|caught` | skip ahead: target grabbed / ship called / beams charged / caught |
| `--hunter KIND` | after the call, stand a frozen hunter (tracker, sprinter, creeper, climber) 14 m ahead, for screenshots |
| `--cop` | after the call, park a cruiser 16 m ahead with its light on you |
| `--log` | print every hunter's state and distance every 5 s |
| `--bio` | start with Bio-sight on |

## Tests

```
godot --headless --path . --script res://tools/test.gd
```

Checks the danger rules (crumb spacing and fade, the trail going cold in a bush, 2 hunters at the call then 1 every 22 s up to 4, the spotlight timer, catch distances, being caught ends the run), the bushes (enough of them, none inside a house), the hunter and cruiser placeholder sizes, the run rules (Bio-sight timing and cooldown, grab range, can't call before grabbing, beams far from you and from each other, can't extract while beams charge or from outside one, same seed gives the same beams), and that the same seed gives the same town, houses stay inside their lots and don't overlap, every house faces its street at the setback, sizes sit on the 2 m kit grid, the target is an occupied house, the player spawns on a street, and each wall placeholder is its exact kit size. Last run: ALL PASSED.

## Project layout

| Path | What it is |
|---|---|
| `game/town_gen.gd` | Seed → town layout (plain data, no nodes) |
| `game/kit.gd` | Model slots: loads `assets/models/<folder>/<slot>.glb` if present, else a Poly Haven stand-in, else an exact-size placeholder |
| `game/mats.gd` | Shared materials from the Poly Haven texture sets (world-space triplanar at real size) |
| `scenes/main.gd` | Entry scene: lighting, saucer, debug flags, screenshots |
| `scenes/town_build.gd` | Layout → nodes: ground, streets, houses from kit pieces, poles, props, trees |
| `game/danger.gd` | After-the-call rules as plain data: scent trail, going cold, hunter schedule and kinds, spotlight timer, catching |
| `game/sfx.gd` | Placeholder sounds synthesized in code: heartbeat, growl, shriek, whoosh, police alert, siren |
| `scenes/hunter.gd` | Hunter AI: track the trail, chase, rush to an alert, search; the four kinds |
| `scenes/cop_car.gd` | Cruiser: drives the street grid, siren lights, sweeping spotlight, spots you |
| `reference/tesana/` | The Tesana browser build (three.js), kept as a design reference; not run |
| `game/run_rules.gd` | One run's rules as plain data: phases, Bio-sight, grab, call, beams, extract |
| `scenes/player.gd` | First-person controller and flashlight |
| `scenes/townie.gd` | Townspeople: wander the front yard, notice you, run inside; the target floats in the bubble |
| `scenes/hud.gd` | HUD per `mockups/hud.png`: objective, beam bearing, phone calls, Bio-sight, results |
| `tools/test.gd` | Headless tests |
| `tools/fetch_polyhaven.py` | Downloads the Poly Haven textures, HDRI and models into `assets/` |
| `assets/` | Textures, HDRI, Poly Haven models, Commander voice lines (`audio/voice/`), key art (`ui/`); Blender models go in `assets/models/<folder>/` |
| `intent.md`, `plan.md` | The idea and the build plan |
| `BLENDER_GUIDE.md` | How every model gets built and dropped in (slot names, sizes, budgets, order) |
| `mockups/` | Menu/HUD mockups and the Blender look-dev render |
| `CREDITS.md` | Asset credits (Poly Haven CC0, plus the Tesana-generated voice lines and art) |

## Next

- Milestone 1 art (`BLENDER_GUIDE.md` section 6, items 1–5): real `kit_wall_2` and `kit_wall_window_2` first. Export to `assets/models/kit/`, run the game, and they replace the placeholders everywhere.
- Rest of plan.md step 6 from the Tesana table: the target hiding behind a bush instead of running, and beams that leave after 90 s.
- plan.md step 5: loot in houses, the economy, the pouch and saving.

## Not in this version

Loot, weapons, the hub and menus, recorded sound effects, house interiors, animated characters (townies are capsules), and a Windows export build.

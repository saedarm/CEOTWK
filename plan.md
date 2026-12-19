# Plan: Close Encounters of the Worst Kind (from intent.md 2026-12-10)

## Approach
One Godot 4 project (latest 4.x stable, Forward+ renderer), all GDScript, desktop only. Sam's libGDX house layout carries over with Godot names: the economy and progression rules (stash, pouch, decks, crafting, payouts, mutations) live in plain scripts with no nodes, so they run headless in tests and in a balance sim. Town generation is a seeded function that returns a plain layout (lots, roads, building picks), so it is also testable headless; a separate scene script turns that layout into meshes, colliders and a navigation mesh. Enemies use NavigationAgent3D plus a simple state machine (patrol, investigate, chase, search). Menus are built to the approved mockups with one Theme resource holding the palette.

## Files that change or get created
```
project.godot
Play Close Encounters.bat      build-once-and-play launcher (exports a Windows build if missing)
README.md  intent.md  plan.md  CLAUDE.md
game/                          no-node rules, all testable headless
  items.gd                     item table: id, name, stack size, value, pouchable, tags
  economy.gd                   cargo hold, pouch, loadout, run inventory, death/extract resolution
  decks.gd                     mothership decks, levels, upgrade costs, recipes, crafting
  mutations.gd                 mutation tree, points, effects
  town_gen.gd                  seed -> layout (roads, lots, building + loot + spawn points)
  save.gd                      JSON save in user://
scenes/
  main.tscn / main.gd          screen state machine (title, hub, loadout, run, results, settings)
  run.tscn / run.gd            builds the town from town_gen, spawns actors, runs the extraction phase
  player.tscn / player.gd      FPS controller, flashlight, weapons, powers, tractor bubble
  hunter.tscn / hunter.gd      alien hunter AI
  cop.tscn / cop.gd            authority AI (flashlight cone, radio callouts)
  abductee.tscn / abductee.gd  target behaviour (hides, flees, panics)
  calls.gd                     mothership phone calls: schedule + subtitles + audio
ui/
  theme.tres                   palette roles + fonts (from mockups)
  ui.gd                        focus, states, sounds, prompts, modals, toasts (keyboard + pad)
  hud.gd
assets/models/ (itch packs + Blender), assets/sfx/, assets/music/, assets/fonts/
tools/
  test.gd                      headless tests for game/*.gd
  sim.gd                       headless balance sim (N runs with a scripted player)
  make_sfx.py                  synthesizes every placeholder sound + 2 music loops
mockups/                       approved menu/HUD mockups (.html + .png)
```
No addons, no C#, no extra projects. Godot's export templates are the only download.

## Order of work (smallest useful slice first)
1. **Walk the town.** project.godot, town_gen.gd, run.tscn, player.tscn: generated grey-box town at night, flashlight, fog, walk around. Debug flag `--seed N`.
2. **Real art pass 1.** Swap grey boxes for an itch.io modular house pack (candidates: Kenney City Kit Suburban, Elegant Crow Retro Modular House Pack, both CC0). Street lights, porch lights, searchlight test.
3. **Target + grab.** Abductee AI, bio-sight power, tractor bubble.
4. **Call + extract.** Mothership call starts the extraction phase; beams spawn; extract or die. Results screen.
5. **Economy core.** items.gd, economy.gd, save.gd, loot containers, specimen pouch, death resolution. Headless tests for these.
6. **Hunters and cops.** Two enemy AIs on the navmesh; hiding (darkness, bushes, inside houses); escalation from cops to military over time after the call.
7. **Weapons, ammo, crafting.** 3 weapons, Fabricator recipes, decks.gd with Armory and Bio Lab Lv 1-3.
8. **Hub + menus.** Build every screen to the approved mockups: title, mothership hub, loadout, settings, pause, results, HUD.
9. **Mutations, schematics, phone calls, second power.**
10. **Balance sim + tuning.** sim.gd numbers in README.
11. **Sound pass, .bat launcher, README to the LibGDX Project.**

Each step ends with a playable build.

### Taking from the Tesana version (reference/tesana/)
Sam built a browser version with Tesana (three.js + TypeScript). Its source is in `reference/tesana/src/` as a design reference. We port its mechanics and numbers into Godot; we don't copy its code or its look (flat colours, canvas textures). Its tuning constants are in `src/data.ts` (`T`).

| Tesana feature | Where in their code | Goes into step |
|---|---|---|
| Scent trail: breadcrumbs every 1.1 m, fade after 46 s | `main.ts updateTrail`, `actors.ts Hunter` | 6 (done) |
| 4 hunter kinds: tracker, sprinter (bursts + shriek), creeper (silent, lunges), climber (hops fences) | `actors.ts Hunter` | 6 (done) |
| Hunters arrive 2 at call, then 1 every 22 s, max 4 | `main.ts applyCall/spawnHunter` | 6 (done) |
| Sit still in a bush 2.5 s and the trail goes cold | `main.ts updateTrail` | 6 (done) |
| Cop cars drive the grid after the call; spotlight sweeps; 1 s in the beam = spotted, hunters rush to that spot | `actors.ts CopCar`, `main.ts onSpotted` | 6 (done) |
| Heartbeat and red vignette scale with nearest hunter | `audio.ts setThreat`, `ui.ts setDanger` | 6 (done) |
| Target hides behind a bush instead of running (75%), some bolt when found | `actors.ts Person hide` | 6 |
| Beams stay open 90 s, then leave; call again | `main.ts updateBeams` | 6 |
| Neighbours with garden hoses: soak slows you and makes the flashlight flicker | `actors.ts Person hose` | 9 |
| People at windows wave, or shake fists after a scare; speech bubbles | `actors.ts WindowWaver`, `data.ts` line pools | 9 |
| Grabbing the wrong person gets a Mothership put-down | `main.ts interact` | 3 (small add) |
| Yard loot (radio, microwave, wire, gnome, battery), 4-slot backpack, 1 pouch slot, keys 1-5 | `main.ts interact/toPouch/finish` | 5 |
| 6 upgrades bought with scrap (bio length, cooldown, legs, flashlight, backpack, quiet soles) | `data.ts UPGRADES` | 5 / 7 |
| Online co-op and rival race, up to 4 | `online.ts` | not in v1 (intent.md: solo) |

## Risks / things likely to break
- **Navmesh on a generated town.** Baking at runtime takes time on big maps. Keep the town to about 6x6 blocks and bake once on load behind the drop cutscene.
- **Performance with many shadowed lights.** Street lights get shadows off; only flashlights, searchlights and the beam cast shadows.
- **Horror vs funny.** Phone calls must never interrupt a chase. They only fire when no enemy has seen you for 20 s.
- **Economy grind.** Arc Raiders-style deck upgrades can feel slow solo. The sim checks runs-to-max-deck; target about 25-40 runs for everything at Lv 3.
- **Screenshots in the sandbox.** Forward+ needs Vulkan; headless shots may need the Compatibility renderer or lavapipe. Proof shots fall back to Compatibility if Vulkan isn't available; Sam's PC runs Forward+.
- **Asset licences.** Only CC0 or clearly commercial-OK packs; each pack's licence file goes in assets/models/<pack>/.

## Proof it works
- `godot --headless --script res://tools/test.gd` exits 0 (economy: pouch survives death, everything else lost; extract keeps all; deck upgrade consumes exact items; town_gen same seed gives same layout and every lot is reachable from the road graph).
- `godot --headless --script res://tools/sim.gd -- 500` prints extraction rate, average loot per run, and runs to reach each deck level; numbers go in README.
- `godot --headless --export-release "Windows Desktop" build/CloseEncounters.exe` exits 0.
- `--shot <file.png> <seconds>` flag saves a frame and quits; shots of title, hub, run at night, HUD and results compared with the approved mockups (drift under ~8 px, same colours).

## Concerns
- intent.md asks for 6 decks; v1 builds 3 fully and stubs 3. Say so if all 6 are needed in v1.
- Phone calls need voice audio. Plan: subtitles plus a synthesized "alien radio" blip voice for now, real lines recorded by Sam later.

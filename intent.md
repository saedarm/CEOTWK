# Intent: Close Encounters of the Worst Kind

## Problem / why
Sam wants a free-roam, near-horror first-person game where you play an alien on Earth. You hunt down a target person, grab them, call in the mothership, and then have to survive and get out. It should be hard and replayable forever, with long-term progression built like Arc Raiders: what you bring home upgrades your mothership workshop, and a safe pouch protects your best find when a run goes wrong. Funny in small doses (prank-style phone calls from the mothership). A real step up in visual quality over his libGDX games.

## Core loop (one run)
1. Pick a loadout on the mothership and drop into a freshly generated small town at night.
2. Find the target. Bio-sight (cooldown power) shows heat signatures through walls. No timer before the grab.
3. Loot houses, sheds, cars and cop cruisers for Earth junk, ammo and schematics while you hunt.
4. Grab the target. They float behind you in a tractor bubble; it slows you, and you can drop them to fight and pick them back up.
5. Call the mothership. Extraction phase starts: alien hunters track you, police and later the military sweep the streets with searchlights.
6. Reach an extraction beam. Beams light up at random spots; some take time to charge and are loud.
7. Extract: keep everything you carried, plus the abduction payout. Die: lose everything except what's in the safe pouch.
8. Back on the mothership: stash loot, craft, upgrade stations, spend mutation points, take the next drop.

## Progression (modeled on Arc Raiders, renamed for this game)
| Arc Raiders | This game | How it works here |
|---|---|---|
| Safe Pocket | **Specimen Pouch** | 1 slot at start, holds one item or one stack. Weapons don't fit. Upgrade to 2 and 3 slots at the Bio Lab. A free "Cheap Drop" loadout has no pouch. |
| Workshop stations (7, basic bench fixed, others Lv 1-3) | **Mothership decks** | Fabricator (fixed: ammo, basic weapons), Armory, Med Bay, Gadget Lab, Bio Lab, Recycler. Each upgradable Lv 1-3 with specific Earth items (e.g. microwaves, copper wire, police radios). Higher levels unlock better crafts. |
| Blueprints | **Schematics** | Rare loot found topside. Picking one up and extracting unlocks a recipe forever. Prime pouch item. |
| Skill tree (Conditioning / Mobility / Survival) | **Mutations** | Three branches: Stealth, Hunter, Body. Points from XP each run, extracted or not. Permanent. |
| Stash | **Cargo hold** | Limited slots; upgrade with materials. |
| Free loadout | **Cheap Drop** | Free basic gear, no pouch, nothing to lose. Keeps you from getting stuck broke. |
| Expeditions (optional wipe for permanent bonuses) | **Homeworld Recall** | Later, not v1: optional reset of stash/decks/mutations for permanent account perks. |

## What done looks like (v1)
- Generated small town (roads, houses, yards, woods, gas station, police station) that differs every run, from one seed.
- Full loop above works end to end, including death keeping only the pouch.
- Two enemy types: alien hunters (chase you, track scent trail) and authorities (cops with flashlights and cruisers; search patterns you hide from).
- 3 weapons, ammo pickups, ammo + medkit crafting at the Fabricator.
- 2 cooldown powers: Bio-sight and one more (e.g. short blink or EMP that kills lights).
- 3 mothership decks working (Fabricator, Armory, Bio Lab) with Lv 1-3 upgrades; the other three can be stubs.
- Specimen Pouch, cargo hold, schematics, mutation tree (at least 3 nodes per branch).
- 5+ mothership phone calls that play at random moments.
- Full menu set: title, mothership hub, loadout, settings, pause, extraction/death results, HUD.
- Saves between sessions.
- Dark, foggy, flashlight-and-searchlight lighting that reads as horror.

## Constraints
- Desktop (Windows) first. Solo only. First person.
- Low-poly realistic small town at night. Layout generated each run from modular building pieces (itch.io packs) plus Blender (MCP set up) for custom bits.
- Generic townsfolk for now.
- Engine: Godot 4 (current stable), GDScript.
- Sam's house habits carried over from his libGDX games: lean structure, rules/economy code that runs headless, a balance sim, a .bat launcher, synthesized placeholder sounds, debug flags, mockup-first menus.

## Engine notes (Godot 4 vs libGDX)
Godot 4 is the pick for this one:
- Lighting is most of the horror look. Godot has volumetric fog, shadowed spotlights, glow and global illumination built in. In libGDX these would be hand-written shaders.
- Enemies need to path around a generated town. Godot builds navigation meshes at runtime; libGDX has none.
- Blender to game is drag in a .glb, with an editor to place lights, colliders and spawn points.
- FPS controller, line-of-sight checks and hearing are stock nodes.
libGDX still wins for 2D, Android and reusing Java, which this game doesn't need.

## Out of scope (v1)
- Multiplayer of any kind.
- Story campaign.
- Mobile.
- Voxel / destructible terrain.
- Homeworld Recall (optional wipe).

## Open questions
- If the abductee dies before you extract: proposed default is you can still extract your loot but lose the abduction payout.

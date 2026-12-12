# Close Encounters of the Worst Kind

First-person, near-horror alien abduction extraction game for Windows, built in Godot 4. You play an alien dropped into a generated small town at night. Find your target with Bio-sight, grab them, call the mothership, then survive hunters and police long enough to reach an extraction beam. Extract and you keep everything; die and you keep only what's in your Specimen Pouch. Loot upgrades the mothership's decks between runs (Arc Raiders-style).

No game code yet. This repo holds the design and art plan:

| File | What it is |
|---|---|
| `intent.md` | The idea, core loop, progression systems, what v1 includes and leaves out |
| `plan.md` | Godot project layout, order of work, risks, how to prove each step works |
| `BLENDER_GUIDE.md` | How every model gets built in Blender with Claude + MCP and dropped into Godot: house kit sizes, slot names, budgets, asset order, milestones |
| `mockups/` | Menu and HUD mockups (HTML + rendered PNG), palette #22 Ammo-8, Barlow Condensed |
| `mockups/lookdev-street.png` | Blender EEVEE look-dev render of one street corner at night (Poly Haven CC0 textures) |
| `fonts/` | Barlow Condensed (SIL Open Font License, see `fonts/OFL.txt`) |

Next step: Milestone 0 in `BLENDER_GUIDE.md` / step 1 in `plan.md` — a grey-box generated town you can walk around at night.

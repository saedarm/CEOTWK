# Close Encounters of the Worst Kind: Blender models with Claude + MCP

This guide takes Close Encounters from grey boxes to a realistic, foggy small town at night, one asset at a time. It follows the same pattern as the Throne Down guide (`throne-down/BLENDER_GUIDE.md`): every asset drops in as one `.glb` file with a fixed name ("slot"), and the game stays playable after every drop.

What's different from Throne Down:
- **Engine:** Godot 4 (Forward+), not libGDX. Budgets are bigger, and lighting does most of the work.
- **The town is generated.** Most of what you see is a **modular house kit** that the generator snaps together. So pieces must hit exact sizes, unlike Throne Down where the game rescaled models to fit.
- **First person.** The player's alien arms and weapons are on screen all the time, so they get hero-level detail.
- **Nothing can be light-baked.** The town changes every run, so all lighting is real-time (see section 7).

It assumes:
- **MCP for Blender** (ahujasid, addon 2.3+) is running on the Windows PC, with Poly Haven switched on in the MCP panel.
- Claude drives Blender through `execute_blender_code`, `look`, `search_assets` and `import_asset`.
- The `blender-agent-assets-windows` and `blender-to-godot` skills are loaded. They hold the house rules: the review loop, freezing accepted parts, bakes, export settings and the Godot import check. This guide adds what is specific to Close Encounters.
- The look-dev scene **CEWK_LookDev** (in your Blender file) and its render `mockups/lookdev-street.png` are the lighting reference. Every asset gets checked under that lighting, not under a bright studio light.

The last section, **Where to go next**, is the order I'd do things in, art and code together.

---

## 1. How the game picks up a model

1. Save the file as `assets/models/<folder>/<slot>.glb` inside the Godot project. Folders: `kit/`, `street/`, `props/`, `loot/`, `chars/`, `weapons/`, `vehicles/`, `ship/`.
2. Run the game (or the viewer, section 5 step 10). The log prints `[ModelSwap] loaded <slot> (N animations, M sockets)`.
3. Anything using that slot stops drawing as a grey box and draws your model instead. If the file is missing, the game draws a grey box of the slot's exact size, so the town still works with half the kit done.

### Size, origin and facing

- **1 Blender unit = 1 metre.** Metric units, scale 1.0.
- **Kit and street pieces are NOT rescaled by the game.** They must match the sizes in section 2 to the centimetre, or gaps and overlaps appear where pieces meet. Claude checks the bounding box against the table before every export.
- **Characters, creatures and vehicles ARE rescaled** to the height in the slot table, like Throne Down. Still model them at real size so texture density stays right.
- **Props and loot** are rescaled to the listed height × a small random factor (0.9–1.1).
- **Origins:**
  - Kit pieces: bottom-left-front corner of the piece's grid cell (see 2.1). This is what makes snapping work.
  - Characters and creatures: between the feet, on the ground.
  - Props, loot, vehicles: centre of the base, on the ground.
  - First-person weapons: the grip point, where the alien's palm closes.
  - Doors: on the hinge line, at the bottom.
- **Facing:** forward is **-Y in Blender**, which becomes Godot's forward (-Z) after the +Y-up export. For kit wall pieces, the **outside face points -Y**.

### Naming inside the file (Godot reads these on import)

These come from `blender-to-godot`. Suffixes are case-insensitive.

| Blender object name | What the game gets |
|---|---|
| `Wall-colonly` | Invisible box collider, the visual mesh is dropped. Use simple boxes. |
| `Hull-convcolonly` | Same, convex shape (props, cars). |
| `Fence-col` | Keeps the mesh and adds a matching collider. Only for very simple meshes. |
| `Wall-occ` | Adds an occluder, so things behind the wall aren't drawn. Every solid exterior wall gets one. |
| `Helper-noimp` | Not imported. Use it for reference objects you want to keep in the .blend. |

### Sockets (empties the game code looks for)

Blender empties import as plain Godot nodes, so the code can find them by name. Use exactly these names; add `.001`-style numbers freely (`LootSocket.002`).

| Empty name | Used by | Meaning |
|---|---|---|
| `LightSocket` | kit, street | A light goes here (porch light, streetlight head, lamp). The game adds the light, its colour and on/off state. |
| `LootSocket` | kit interiors, props | A loot container or loose item can spawn here. Point the empty's -Y the way the item should face. |
| `HideSpot` | kit, props | The player can hide here (closet, under porch, behind hedge). Size the empty (Display Size) to the space. |
| `PeekPoint` | kit | Where the player's eye goes when peeking from a hide spot. |
| `EntryPoint` | kit | The player can climb in here (open window, doggy door, crawlspace vent). |
| `NavBlock` | props | Enemies path around this. Size it to the footprint. |
| `Muzzle` | weapons | Where shots and the muzzle flash start. |
| `HandR`, `HandL` | weapons | Where the alien's hands attach. |
| `Seat` | vehicles | Where a cop sits. |
| `Siren` | vehicles | Where the red/blue lights and sound go. |

### Breakable and moving parts

The code needs these as **separate objects with exact names**, parented to the piece:

- `Door` — the door leaf. Origin on the hinge, bottom. The game swings it.
- `Glass` — window glass. The game shatters it and swaps in the broken version.
- `Garage` — the garage door panel. The game slides it up.
- `Blind` — a window blind or curtain. The game shows a silhouette behind it when someone's home.

### Animations

Name actions exactly as below and push each to the NLA as its own action. Add `_loop` to anything that repeats; Godot sets those to loop on import. A missing name falls back to `idle_loop`.

**Abductee (townsfolk)**

| Name | When it plays |
|---|---|
| `idle_loop` | at home, unaware |
| `idle_scared_loop` | heard something |
| `walk_loop`, `run_loop` | moving; run is a panicked sprint |
| `cower_loop` | cornered |
| `hide_loop` | in a closet or under a bed |
| `grabbed` | the moment the tractor bubble catches them |
| `float_loop` | inside the bubble behind you, flailing |
| `fall` | dropped from the bubble |
| `die` | hold the last frame |

**Cop**

| Name | When it plays |
|---|---|
| `idle_loop`, `walk_loop`, `run_loop` | |
| `search_loop` | flashlight sweep, looking around |
| `aim_loop`, `shoot` | |
| `radio` | calling it in (triggers the radio callout sound) |
| `get_out` | leaving the cruiser |
| `hurt`, `die` | |

**Alien hunter**

| Name | When it plays |
|---|---|
| `idle_loop` | |
| `prowl_loop` | low, slow, following your scent trail |
| `sniff` | stops to pick up the trail |
| `run_loop` | full chase |
| `leap` | pounce over fences and cars |
| `climb_loop` | up a wall or onto a roof |
| `attack_swipe`, `attack_grab` | |
| `roar` | spotted you |
| `hurt`, `die` | `die` drops Hunter Plating |

**Player alien arms (first person)**

| Name | When it plays |
|---|---|
| `idle_loop` | |
| `fire`, `reload`, `equip`, `unequip` | per weapon (the weapon file has matching actions) |
| `melee` | probe knife stab |
| `power_cast` | Bio-sight or Light Snuff |
| `tractor_loop` | holding the abductee in the bubble |
| `pickup` | grabbing loot |
| `call` | raising the communicator to call the mothership |
| `inspect` | flavour: the alien looks at its own hand |

Walk bob and sway are done in code, not animated.

---

## 2. Slots

### 2.1 The house kit (most important)

**The grid.**
- **Horizontal grid: 1.0 m.** Every piece is a whole number of metres wide.
- **Storey height: 3.0 m** floor to floor. Ceiling inside is 2.6 m; the extra 0.4 m is the floor/ceiling slab.
- **Foundation: 0.4 m** above the lawn. Ground floor sits at Z = 0.4.
- **Wall thickness: 0.2 m**, centred on the grid line (0.1 m each side).
- **Roof pitch: 6/12 (26.57°)**, the most common US suburban pitch. All roof pieces share it.
- Door: 0.9 × 2.05 m. Window: 0.9 × 1.2 m, sill at 0.9 m above the floor. Garage door: 2.7 × 2.15 m (single), 4.9 × 2.15 m (double).

The origin of every wall piece is the bottom-left corner on the outside face, looking at it from outside.

**Exterior walls** (`kit/`)

| Slot | W × H × D (m) | Notes |
|---|---|---|
| `kit_wall_2` | 2 × 3 × 0.2 | Plain siding |
| `kit_wall_1` | 1 × 3 × 0.2 | Filler |
| `kit_wall_window_2` | 2 × 3 × 0.2 | One window, centred. `Glass`, `Blind`, `-occ` only around the opening |
| `kit_wall_window_double_3` | 3 × 3 × 0.2 | Two windows or one wide picture window |
| `kit_wall_door_2` | 2 × 3 × 0.2 | Front door. `Door`, `LightSocket` beside it |
| `kit_wall_back_door_2` | 2 × 3 × 0.2 | Back door with a storm door |
| `kit_wall_slider_3` | 3 × 3 × 0.2 | Sliding glass patio door, `Glass` |
| `kit_wall_garage_3` | 3 × 3 × 0.2 | Single garage door, `Garage` |
| `kit_wall_garage_double_5` | 5 × 3 × 0.2 | Double garage door, `Garage` |
| `kit_wall_vent_2` | 2 × 3 × 0.2 | Crawlspace vent at the bottom, `EntryPoint` |
| `kit_corner_out` | 0.2 × 3 × 0.2 | Outside corner trim board |
| `kit_corner_in` | 0.2 × 3 × 0.2 | Inside corner |

Each wall piece also comes in a `_upper` version for the second storey (no foundation strip, different trim at the bottom).

**Foundation and floors**

| Slot | Size (m) | Notes |
|---|---|---|
| `kit_foundation_2` | 2 × 0.4 × 0.2 | Concrete block skirt under walls |
| `kit_floor_2x2` | 2 × 2 × 0.4 | Floor slab; top is wood, bottom is the ceiling below |
| `kit_stairs_int` | 1 × 3 × 4 | Interior staircase, one storey |
| `kit_steps_front` | 2 × 0.4 × 1.2 | Concrete steps up to the door |

**Roof**

| Slot | Size (m) | Notes |
|---|---|---|
| `kit_roof_slope_2` | 2 wide, one side of a gable | Shingles, drip edge, gutter along the low edge. Depth comes in 4 and 5 m (for 8 m and 10 m deep houses): `kit_roof_slope_2x4`, `kit_roof_slope_2x5` |
| `kit_roof_gable_end_8`, `_10` | triangle wall for 8 m / 10 m deep | Siding, attic vent |
| `kit_roof_ridge_2` | 2 m | Ridge cap |
| `kit_roof_overhang_end` | | Rake trim where the roof hangs past the gable |
| `kit_chimney` | 1 × 1 × 4 | Brick, sits on the ridge |
| `kit_downspout_3` | 3 m tall | Goes on corners |
| `kit_dish` | | Satellite dish, bolts to the roof edge |

**Porch and extras**

| Slot | Size (m) | Notes |
|---|---|---|
| `kit_porch_deck_2` | 2 × 2 | Wood or concrete, `HideSpot` under it |
| `kit_porch_post` | 0.15 × 2.6 | |
| `kit_porch_rail_2` | 2 m | |
| `kit_porch_roof_2` | 2 × 2 | Shed roof |
| `kit_shutter` | 0.45 × 1.3 | Pairs beside windows; colour from the house tint |
| `kit_window_ac` | | Window air conditioner, sticks out of a `kit_wall_window_2` |
| `kit_flag_bracket` | | Optional flag holder by the door |

**Interior** (houses you can enter)

| Slot | Size (m) | Notes |
|---|---|---|
| `kit_int_wall_2` | 2 × 2.6 × 0.12 | Painted drywall, baseboard |
| `kit_int_wall_door_2` | 2 × 2.6 × 0.12 | Interior door, `Door` |
| `kit_int_closet_2` | 2 × 2.6 × 0.6 | Bi-fold closet, `HideSpot`, `LootSocket` |
| `kit_int_kitchen_counter_2` | 2 m run | Cabinets, `LootSocket` ×2 (microwaves, junk drawers) |
| `kit_int_fridge` | | `LootSocket` |
| `kit_int_bed` | | `HideSpot` under it |
| `kit_int_couch`, `kit_int_tv` | | TV has an emissive screen the game flickers |
| `kit_int_tub_shower` | | Bathroom, hiding spot behind the curtain |
| `kit_int_garage_shelf` | | `LootSocket` ×3 (copper wire, duct tape, tools) |
| `kit_int_workbench` | | `LootSocket` |

### 2.2 Street pieces (`street/`)

Road tiles snap on a **12 m grid**: 8 m road + 2 m sidewalk each side.

| Slot | Size (m) | Notes |
|---|---|---|
| `street_road_12` | 12 × 12 | Straight road with sidewalks and curbs |
| `street_road_corner_12` | 12 × 12 | Corner |
| `street_road_t_12` | 12 × 12 | T-junction |
| `street_road_cross_12` | 12 × 12 | Crossroads, crosswalk paint |
| `street_road_end_12` | 12 × 12 | Cul-de-sac bulb |
| `street_driveway_3` | 3 × 6 | Concrete driveway, joins the sidewalk |
| `street_pole_light` | 9 m tall | Wooden utility pole with a cobra-head streetlight. `LightSocket` at the head |
| `street_pole_plain` | 9 m tall | Pole with transformer, wires only |
| `street_wire_span` | 30 m | Sagging power line between poles; stretched by the game |
| `street_hydrant` | 0.8 | Poly Haven `fire_hydrant` (aged variant) |
| `street_mailbox` | 1.2 | Post-mounted, a few colour variants |
| `street_stop_sign` | 2.4 | |
| `street_sign_name` | 2.4 | Street-name blade; the game writes the generated name on it |
| `street_storm_drain` | 1 | Curb inlet |
| `street_bus_stop` | 2.5 | Bench + sign, `HideSpot` behind it |

### 2.3 Yard and town props (`props/`)

| Slot | Height (m) | Notes |
|---|---|---|
| `prop_trash_can` | 0.9 | Poly Haven `metal_trash_can`; also a plastic wheelie bin variant |
| `prop_fence_wood_2` | 1.8 | Privacy fence section, `-colonly` hull, `EntryPoint` on a loose board variant |
| `prop_fence_chain_2` | 1.2 | Chain link |
| `prop_hedge_2` | 1.4 | `HideSpot` |
| `prop_tree_maple` | 9–12 | Main yard tree |
| `prop_tree_pine` | 15–19 | Poly Haven `fir_tree_01` for the woods edge |
| `prop_shed` | 2.6 | `Door`, `LootSocket` ×2, `HideSpot` |
| `prop_trampoline` | 0.9 | |
| `prop_grill` | 1.1 | |
| `prop_playset` | 3 | Wooden swing set |
| `prop_lawn_chair` | 0.9 | |
| `prop_garden_gnome` | 0.4 | Could be a joke loot item |
| `prop_inflatable_pool` | 0.6 | |
| `prop_woodpile` | 1.2 | `HideSpot` behind |
| `prop_dog_house` | 1.1 | |
| `prop_christmas_lights` | | String of bulbs for gutters (seasonal variant) |

### 2.4 Loot items (`loot/`)

Small, readable objects. They sit in `LootSocket`s and float slightly with a soft glow when Bio-sight is on.

| Slot | Height (m) | Notes |
|---|---|---|
| `loot_police_radio` | 0.25 | Armory upgrade item |
| `loot_microwave` | 0.3 | |
| `loot_copper_wire` | 0.15 | Spool |
| `loot_duct_tape` | 0.05 | |
| `loot_garage_remote` | 0.08 | |
| `loot_car_battery` | 0.2 | |
| `loot_smoke_detector` | 0.05 | |
| `loot_baby_monitor` | 0.15 | Funny Bio Lab item |
| `loot_lawnmower_engine` | 0.4 | |
| `loot_hunter_plating` | 0.3 | Dropped by dead hunters; alien material, iridescent |
| `loot_ray_cells` | 0.1 | Ammo box for the carbine |
| `loot_zap_cells` | 0.08 | Pistol ammo |
| `loot_goo_medkit` | 0.15 | Alien jar of green goo |
| `loot_decoy` | 0.2 | Inflatable alien |
| `loot_schematic` | 0.3 | Glowing alien data slate. Must read from far away; it's the best pouch item |
| `loot_cash_jar` | 0.2 | Sells for credits |

### 2.5 Vehicles (`vehicles/`)

| Slot | Length (m) | Notes |
|---|---|---|
| `veh_sedan` | 4.8 | Parked in driveways. `-convcolonly` hull. A few paint variants |
| `veh_pickup` | 5.6 | |
| `veh_minivan` | 5.1 | |
| `veh_cruiser` | 5.0 | Police cruiser. Generic markings ("COUNTY SHERIFF", no real agency). `Siren`, `Seat` ×2, light bar with separate red/blue emissive parts, spotlight on the A-pillar (`LightSocket`) |
| `veh_humvee` | 4.9 | Military, arrives late in the extraction phase |

### 2.6 Characters (`chars/`)

| Slot | Height (m) | Notes |
|---|---|---|
| `char_player_arms` | — | First-person arms only, from the elbow. Origin at the camera. |
| `char_townie_a` … `char_townie_f` | 1.6–1.95 | Abductee variants (adults only): bathrobe dad, jogger in a reflective vest, night-shift nurse in scrubs, guy in a bowling shirt, woman in a sweatsuit with curlers, old man in a cardigan |
| `char_cop` | 1.85 | Generic deputy: tan shirt, dark trousers, duty belt, flashlight |
| `char_soldier` | 1.85 | Late-game military |
| `char_hunter` | 2.6 | Alien hunter, the main enemy (see notes) |
| `char_player_body` | 2.0 | Full alien body, for the death camera and the menu scene only |

### 2.7 Weapons, first person (`weapons/`)

| Slot | Length (m) | Notes |
|---|---|---|
| `w_ray_carbine` | 0.75 | Primary. `Muzzle`, `HandR`, `HandL`, separate `Mag` object for the reload animation |
| `w_zap_pistol` | 0.3 | Sidearm |
| `w_probe_knife` | 0.35 | Melee |
| `w_disintegrator` | 1.0 | Armory Lv 3 |
| `w_probe_launcher` | 0.7 | Armory Lv 3 |
| `w_communicator` | 0.15 | The device used to call the mothership |

Each weapon is modelled pointing **-Y**, with the grip at the origin.

### 2.8 Ships (`ship/`)

| Slot | Size | Notes |
|---|---|---|
| `ship_saucer` | 18 m across | Hovers over the town; a `LightSocket` ring and a `Beam` empty underneath |
| `ship_drop_pod` | 3 m | What you arrive in |
| `ship_hub_interior` | one room | The mothership backdrop behind the hub menus: Fabricator, Armory, Bio Lab, Med Bay, Gadget Lab and Recycler stations around a central deck. One static scene. Each station is a separate object named `deck_<name>` so the menu camera can fly to it |

**Not made in Blender:** the extraction beam effect, the tractor bubble, fog, muzzle flashes, sparks, rain and the bio-sight outline. Those are Godot shaders and particles (section 7).

---

## 3. Quality targets ("realistic" for this engine)

Godot 4's Forward+ renderer handles physically based materials (base colour, normal, ORM, emission) with real-time shadows, volumetric fog, SSAO/SSIL and SDFGI bounce light. It makes LODs for you on import and culls hidden objects with occluders. So the budgets are much bigger than Throne Down's, but the town has a lot of repeated pieces, and those add up.

**Target machine:** a mid-range gaming PC (GTX 1660 / RTX 3050 class) at 1080p, 60 fps, settings on High.

| Asset type | LOD0 triangles | Textures (BaseColor + ORM + Normal) | Bones | Anims |
|---|---|---|---|---|
| Kit wall piece | 200–1,500 | shared exterior trim sheet, 2048 | — | — |
| Kit window/door piece | 800–3,000 | trim sheet + shared glass material | — | — |
| Kit roof piece | 100–600 | trim sheet | — | — |
| Kit interior piece | 300–2,500 | shared interior trim sheet, 2048 | — | — |
| Interior furniture (bed, couch, fridge) | 1,000–5,000 | shared furniture atlas, 2048 | — | — |
| Street tile | 500–3,000 | road/sidewalk tiling sets (Poly Haven), 2048 | — | — |
| Pole, hydrant, mailbox, signs | 500–4,000 | 1024 each or shared atlas | — | — |
| Yard props | 300–4,000 | shared yard atlas, 2048 | — | — |
| Trees | 5,000–25,000 | bark 1024 + leaf cards 2048 | — | wind is a shader |
| Loot items | 300–2,500 | one shared loot atlas, 2048 | — | — |
| Parked cars | 8,000–20,000 | 2048 per car family | — | — |
| Police cruiser | 15,000–30,000 | 2048 | — | doors optional |
| Townies (abductees) | 15,000–25,000 | 2048 body + 1024 head | ≤ 70 (humanoid) | full list |
| Cop, soldier | 15,000–25,000 | 2048 + 1024 | ≤ 70 | full list |
| **Alien hunter (hero enemy)** | 30,000–50,000 | **4096** (the one hero set) | ≤ 80 | full list |
| Player arms | 10,000–20,000 | 2048 | ≤ 40 | full list |
| First-person weapons | 10,000–30,000 | 2048 | 0–6 (moving parts) | per weapon |
| Saucer | 20,000–40,000 | 2048 + emissive | — | — |
| Hub interior | 150,000–300,000 total | 2–4 × 2048 | — | idle machine loops |

**Whole-house check.** A typical generated house is about 60–90 kit pieces. Keep a full house (outside + inside) under **60,000 triangles**. A run's town has 30–40 houses, but fog, occluders and auto-LOD mean only a handful are drawn at full detail.

**Trim sheets, not unique textures.** Every kit piece uses the same exterior trim sheet: horizontal strips for vinyl siding, wood siding, brick, shingles, fascia, window trim, door panels, concrete. That's what lets 40 different-looking houses cost almost nothing. House colour comes from a per-house **tint** the game sets in the shader (section 7), so the siding strip is painted in neutral grey-white and the game colours it.

**Rules carried over from the skills:**
- Normals OpenGL-style (Y+), Blender's default.
- One material per mesh where you can.
- Backface culling on.
- The "glTF Material Output" node group with the ORM red channel plugged into Occlusion, or the exporter drops AO.
- Power-of-two textures.

---

## 4. Where assets come from

Not everything needs to be built from scratch. In order of preference:

1. **Poly Haven (CC0)** through `search_assets` / `import_asset`. Best for scanned materials, nature and street props. Already used in the look-dev: `asphalt_04` (darkened and wet), `concrete_pavement_02`, `grass_ground`, `brown_planks_05`, `blue_painted_planks`, `beige_wall_001`, `asphalt_07` (roofs), `metal_trash_can`, `fire_hydrant`, `fir_tree_01`, `moonlit_golf` HDRI.
   Good next picks: `modular_electricity_poles` for the poles and wires, `street_lamp_02`, `barrel_stove`, `trashbag`, the shrub set, `rogland_clear_night` and `qwantani_night_puresky` as alternative skies.
2. **itch.io packs** for props Poly Haven doesn't have (mailboxes, lawn junk, furniture). Only CC0 or packs that clearly allow commercial use. Restyle them with the trim sheet so they match.
3. **Built by Claude in Blender**: the house kit, the street tiles, loot items, the saucer, the hub, weapons, and the hunter. These are specific to this game.
4. **Mixamo** for humanoid rigs and base animations (townies, cop, soldier). Retarget in Godot with `SkeletonProfileHumanoid`.

Every outside asset gets a line in `assets/CREDITS.md`: name, author, link, licence. Poly Haven is CC0 but credit anyway.

---

## 5. The workflow for one asset (Claude + MCP)

Use the review loop from `blender-agent-assets-windows` for every step that involves building.

1. **Concept.** Two or three reference images (photos of real Ohio houses, `generate_image`, or a paint-over of `lookdev-street.png`), plus one line on the point of the asset. For example: "the hunter has no eyes, just a heat-pit slit that glows when it smells you".
2. **Budget.** Say the LOD0 cap from section 3 out loud before starting.
3. **Blockout.** Claude writes the model as Python, part by part, at the exact slot size. For kit pieces, also place two neighbouring grey pieces so the joins can be checked.
4. **Review renders.** Set up fixed cameras once per asset type:
   - Kit pieces: front, 45°, close-up of one join, and one shot through the CEWK_LookDev camera with the piece swapped in.
   - Characters: front, side, back, three-quarter, face close-up, plus one in the look-dev lighting at 10 m and 30 m (how you'll actually see them, in fog).
   - Weapons and arms: the first-person camera at 60° and 90° field of view, plus a side view.

   Render each with `bpy.ops.render.render(write_still=True)` to `renders/<slot>/round_NN/`. A fresh reviewer agent scores each part out of 10 and lists its top fixes. You decide which fixes to take.
5. **Freeze accepted parts.** Once you accept a part, it doesn't change in a later "small fixes" pass.
6. **High-poly detail** where it reads at game distance:
   - Siding: the overlap lip on each board.
   - Window trim: the sill and drip cap.
   - Shingles: tab edges.
   - Hunter: plate edges and sinew.
   - Arms: knuckles and the wet sheen of the skin.
7. **Retopo** to budget (QuadriFlow per section → Shrinkwrap → Weighted Normal at 30°). Kit pieces are usually modelled low-poly directly, with bevels baked into the normal map.
8. **UVs and bake.** BaseColor, packed ORM, OpenGL Normal, Cycles on Windows. Kit pieces use the trim sheet's UV strips instead of their own bake.
9. **Rig and animate** (characters, arms, hunter). Use the exact action names from section 1. Townies, cop and soldier share one humanoid skeleton so animations transfer.
10. **Export** with the settings in `blender-to-godot` (GLB, +Y up, apply transforms, deform bones only, triangulate). Write to `assets/models/<folder>/<slot>.glb`.
11. **Check in the game.** From the project folder:
    ```
    godot --headless --path . --import
    godot --path . -- --viewer <slot> --shot check.png 3
    godot --path . -- --seed 42 --spot <slot> --shot check_town.png 5
    ```
    - `--viewer <slot>` opens a turntable scene under the look-dev night lighting (fog, flashlight, a streetlight).
    - `--spot <slot>` drops the camera in a generated town facing the nearest copy of that slot.
    - `--anim <name>` plays one animation in the viewer.
    - `--bio` turns Bio-sight on, to check the outline and loot glow.
    - `--fov 90` checks first-person weapons at wide field of view.

    These flags are code jobs in plan.md step 1 (`--seed`, `--shot`) and section 7 here (`--viewer`, `--spot`, `--anim`, `--bio`, `--fov`).
12. **Report.** Claude sends you the check screenshots and the triangle and texture numbers before calling the asset done.

### Per-category notes

**House kit.**
- Aim for a real 1970s–90s Ohio suburb: vinyl siding (white, tan, grey, sage, a faded blue), brick on the lower half of some fronts, black shutters, aluminium storm doors, asphalt shingles, white gutters.
- Wear goes where it happens:
  - green mildew streaks on the north side
  - dirt splash on the bottom 30 cm of siding
  - rust stains under gutters
  - grey worn paths on porch decks
  - a sagging gutter on some variants

  Write that "why" note before adding wear (rule 6 in the base skill).
- Windows are the most important detail at night. Give each one:
  - a real recessed frame, 8–10 cm deep, so the flashlight casts a shadow inside it
  - a sill
  - a separate `Glass` object
  - a `Blind` object
- Joins: the siding boards must line up across pieces. Start every wall piece's board pattern at Z = 0.4.

**Street.**
- Road tiles carry the wear: patched cracks, tar snakes, a manhole, oil stains near driveways, faded paint.
- The road material is wet (low roughness, darker), as in the look-dev, so lights reflect in it.
- The curb is a real 15 cm step. The player can feel it.

**Townies.**
- Ordinary people in what they'd wear at 2 a.m. The comedy is how normal they are.
- Faces stay simple and a little stylised. Fully realistic faces are where a solo project falls apart. Fog, darkness and distance carry it.
- `float_loop` is the funniest animation in the game: slow-motion swimming, a slipper falling off. Spend time there.

**Cop.**
- Generic sheriff's deputy: no real agency names, badges or logos.
- The flashlight is held in the off hand and has its own `LightSocket`, so the game can point it.

**Alien hunter.**
- The game's signature creature. Keep it original: not a Predator, not a Xenomorph.
- Direction:
  - 2.6 m tall and lanky, with long backward-jointed legs
  - no eyes, just a vertical heat-pit slit that glows orange when it has your scent
  - grey-green hide with bone-white armour plates
  - forearm hooks it uses for climbing
- The plates are what drops as `loot_hunter_plating`, so they should look removable.
- This is the one 4096 texture set.
- It needs a readable silhouette in fog at 30 m. Test that first, before any detail.

**Player arms.**
- Three long fingers and a thumb. Mottled grey-green skin, slightly wet.
- A metal bracer on the left forearm holds the communicator and the ability lights. The bracer lights show cooldowns (emissive, driven by the game).
- Check at 60° and 90° FOV so the hands don't stretch at the screen edges.

**Weapons.**
- Alien tech that looks used: chipped bone-white casing, glowing green cell windows that dim as ammo drops (emissive, driven by the game), tape repairs.
- The `Mag` object (the ray cell) must come out cleanly for the reload.

**Loot.**
- Real objects, slightly worn, readable at 5 m in the dark.
- The schematic is the exception: alien, glowing, unmistakable.
- Each loot item gets one emissive accent (the radio's LED, the microwave clock) so it catches the eye under the flashlight.

**Saucer and hub.**
- The saucer is seen from below and far away. Spend the triangles on the underside: hull panels, the beam emitter, and the lights.
- The hub interior is the menu backdrop. Build each station so it reads as what it does:
  - Fabricator: a 3D printer arm
  - Armory: a weapon rack
  - Bio Lab: specimen tanks, with a Specimen Pouch drawer
  - Med Bay: a pod
  - Gadget Lab: a cluttered bench
  - Recycler: a hopper full of microwaves

  Each station has upgrade states (`deck_armory_lv1/2/3`) so it visibly improves when you upgrade it.

---

## 6. Order of assets

Most visible first. This is the same idea as Throne Down's "toilet first": the first asset also proves the whole pipeline (Blender → .glb → Godot import → generated town → screenshot).

1. **`kit_wall_2` and `kit_wall_window_2`.** Proves the pipeline, the grid, the trim sheet and the tint system. Get these perfect before anything else.
2. **The exterior trim sheet**, finished properly (siding, brick, trim, shingles, concrete).
3. **The rest of the exterior kit:** door, garage, corners, foundation, roof pieces, gable ends, porch. Result: full houses from outside.
4. **Street:** `street_road_12` and its corner, T, cross and end versions, `street_driveway_3`, `street_pole_light`, `street_wire_span`.
5. **Yard props, first pass:** `prop_tree_maple`, `prop_tree_pine`, `prop_hedge_2`, `prop_fence_wood_2`, `prop_trash_can`, `street_mailbox`, `street_hydrant`.
6. **`char_player_arms` + `w_ray_carbine`.** On screen every second of play.
7. **`char_townie_a`** (bathrobe dad) with the full animation list, so the grab-and-float loop can be judged.
8. **`ship_saucer`.**
9. **Interior kit, first pass:** interior walls, closet, kitchen counter, fridge, bed, couch, TV, garage shelf.
10. **`char_cop` + `veh_cruiser`.**
11. **`char_hunter`.** It's the hero creature; it comes after the pipeline is proven so the 4096 set isn't wasted on a broken workflow.
12. **Loot items,** one atlas: radio, microwave, wire, tape, remote, plating, cells, medkit, schematic, decoy.
13. **`w_zap_pistol`, `w_probe_knife`, `w_communicator`.**
14. **Parked cars:** `veh_sedan`, `veh_pickup`, `veh_minivan`.
15. **`ship_hub_interior`** with all six decks (stubs are fine for Med Bay, Gadget Lab and Recycler in v1).
16. **The other townies** (b–f), sharing the skeleton and animations.
17. **Yard props, second pass,** and the rest of the interior kit.
18. **Late-game:** `char_soldier`, `veh_humvee`, `w_disintegrator`, `w_probe_launcher`.

---

## 7. Godot code that a realistic look still needs

These are game-code jobs, not Blender jobs. Without them, good models will still look flat. They slot into plan.md's order of work.

1. **Night lighting setup (WorldEnvironment).** Match CEWK_LookDev:
   - **Sky:** the `moonlit_golf` HDRI turned way down, plus a faint blue moon (DirectionalLight3D, about 0.05 energy).
   - **Volumetric fog** on, density about 0.01–0.02, slightly green-grey, anisotropy about 0.4 so lights glow toward the camera.
   - **SSAO + SSIL** on.
   - **SDFGI** for bounce light. It works with geometry generated at runtime. LightmapGI and VoxelGI both need baking, which a town that changes every run can't do.
   - **Glow** on (for emissive windows, the beam and bracer lights).
   - **Tonemap:** AgX, matching the Blender look-dev.
2. **Light budget.** Only the flashlight, cruiser spotlights, searchlights, the saucer beam and a few nearby streetlights cast shadows. Porch lights and window spill are non-shadowed OmniLights that switch off beyond 40 m. Keep shadowed lights in view under about 8.
3. **House tint.** A kit shader with an `instance uniform vec3 siding_tint` (and `trim_tint`, `door_tint`), set per house by the generator. One material, 40 colour schemes.
4. **Window controller.** Each `Glass` gets a per-instance state: dark, lit warm, TV flicker (blue, random), or light turning on when an occupant hears you. Rooms behind windows of houses you can't enter use an **interior mapping shader** (a fake room drawn inside the glass), so every window looks like it has a room behind it.
5. **Decals.** Decal nodes scattered by the generator: oil stains on driveways, cracks, leaves, graffiti on the occasional garage door, scorch marks where the saucer lands.
6. **Grass and foliage.** MultiMesh grass on lawns near the player (fades out at 25 m), a wind shader on trees and hedges, leaf litter decals.
7. **Wet road shader.** Darker albedo, low roughness, puddle mask (a noise texture) for sharper reflections, with SSR on.
8. **Flashlight.** A SpotLight3D on the camera with a soft cookie texture (a real flashlight has a hot centre and a ring), volumetric fog contribution on, and slight sway lag.
9. **Bio-sight post-process.** Heat outlines through walls: draw townies, hunters and loot a second time with depth testing off and a heat-colour shader. Add a little chromatic aberration and film grain while it's active.
10. **Saucer beam and tractor bubble.** Shaders: an additive cone with scrolling noise, plus a fog volume (FogVolume node) inside the beam so it lights the fog. The bubble is a fresnel sphere with a wobble.
11. **Occluders.** Use the `-occ` meshes from the kit so houses hide what's behind them. That's the biggest performance win in a dense town.
12. **Debug flags for art checks:** `--viewer <slot>`, `--spot <slot>`, `--anim <name>`, `--bio`, `--fov <n>`, alongside `--seed` and `--shot` from plan.md.
13. **ModelSwap loader.** The generator looks up `res://assets/models/<folder>/<slot>.glb`. If it's missing, it draws a grey box at the slot's exact size and logs one line. That's what lets art drop in one piece at a time.

---

## Where to go next

The order I'd do it in, mixing gameplay and art. It lines up with plan.md's order of work.

**Milestone 0: grey-box town (code, no art)**
- plan.md steps 1–4: walk a generated grey-box town at night, find the target, grab, call, extract.
- Code jobs 1, 2, 8, 12 and 13 from section 7, so the lighting and art checks are ready before any art exists.
- Result: the game's loop works, and every slot draws as a correctly-sized grey box. Screenshot it next to `lookdev-street.png`. The lighting should already feel close.

**Milestone 1: one street looks real**
- Assets 1–5 from section 6: the wall pieces, the trim sheet, the exterior kit, the street pieces and the first yard props.
- Code jobs 3, 4, 5, 6, 7 and 11.
- Result: a real-looking street to judge the style by before committing to characters. Compare against `lookdev-street.png`; it should be better, not just equal.

**Milestone 2: the loop looks real**
- Assets 6–8: arms and carbine, the bathrobe dad, the saucer.
- Code jobs 9 and 10.
- Result: drop in, find Dale with Bio-sight, grab him, watch him float, call the ship. That's the trailer moment.

**Milestone 3: the threat looks real**
- Assets 9–12: interiors, the cop and cruiser, the hunter, loot.
- Gameplay: plan.md steps 5–7 (economy, enemies, weapons and crafting).
- Result: a full run with real art from start to finish.

**Milestone 4: the mothership and the rest**
- Assets 13–18.
- Gameplay: plan.md steps 8–10 (the hub menus built against the mockups, mutations, schematics, phone calls, the balance sim).
- Re-render the menu mockups with a real in-game screenshot in place of the flat drawing.

**Polish**
- Real voice lines for the mothership calls (recorded or TTS), replacing the subtitle-plus-blip placeholder.
- Real music to replace the synth loops.
- Seasonal variants: Christmas lights, snow on roofs, Halloween decorations. These are kit decals and props, so they're cheap once the kit exists.
- A trailer from `--autoplay` runs with the screenshot flag.

---

## Appendix A: export snippet

Check the exporter's real parameter names once per session (Blender 5.x may differ):

```python
print([p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties])
```

Then:

```python
bpy.ops.export_scene.gltf(
    filepath=r"<project>\assets\models\kit\kit_wall_window_2.glb",
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_def_bones=True,
    use_selection=True,
)
```

## Appendix B: pre-export checklist

- [ ] Bounding box matches the slot table (kit and street to the centimetre).
- [ ] Origin at the right point (section 1).
- [ ] Faces -Y (outside face -Y for walls).
- [ ] Rotation and scale applied; armature in rest pose.
- [ ] Triangle count under the cap; no non-manifold edges; custom normals rebuilt after the last join.
- [ ] Collider objects named `-colonly` / `-convcolonly`; occluders `-occ`; helpers `-noimp`.
- [ ] Sockets and moving parts named exactly (`Door`, `Glass`, `LootSocket`…).
- [ ] Material: Principled BSDF + image textures only; glTF Material Output group with AO; backface culling on.
- [ ] Textures power-of-two, OpenGL normals, sizes per section 3.
- [ ] Actions named per section 1, `_loop` where they repeat, each in the NLA.
- [ ] `godot --headless --path . --import` runs with no errors.
- [ ] `--viewer` screenshot under night lighting looks right; `--spot` screenshot in a town looks right.
- [ ] Credit line added to `assets/CREDITS.md` if any outside asset was used.

## Appendix C: the look-dev scene

`CEWK_LookDev` in your Blender file is the lighting reference. What's in it:

| Thing | Setting |
|---|---|
| Camera `FPCam` | 22 mm lens, 1.7 m eye height, on the near sidewalk |
| World | `moonlit_golf` HDRI at strength 0.06 + `Moon` sun at 0.04, blue |
| Fog | `FogVolume` cube, Principled Volume density 0.012, colour (0.55, 0.65, 0.58), anisotropy 0.4 |
| `Flashlight` | spot, 3500 W, 30°, blend 0.55, warm white |
| `StreetLight` | spot, 900 W, sodium orange, 115° |
| `PorchLight` | point, 60 W |
| Window spill | area lights, 15–25 W |
| `UFO_Beam` + `UFO_BeamVolume` | spot + emissive volume cone, green |
| Render | EEVEE, AgX Medium High Contrast, 48 samples, about 15 s per frame |

Use it to check any asset under game-like lighting: append the asset into this scene, move it into the `FPCam` view and render. Save the .blend first if it isn't saved yet.

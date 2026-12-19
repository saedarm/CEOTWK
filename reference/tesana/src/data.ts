export const TOWN_NAMES = [
  "Kettering Pines", "Maple Hollow", "Buckeye Heights", "Marble Falls", "Lima Ridge",
  "Dayton Hollow", "Cuyahoga Glen", "Poplar Bend", "Wapakoneta Woods", "Sycamore Run",
];
export const STREET_NAMES = [
  "Kettering Ave", "Buckeye Ln", "Chestnut St", "Hawthorne Dr", "Marietta Rd", "Elmwood Ct",
  "Sycamore St", "Cardinal Way", "Fairlawn Ave", "Brookside Dr", "Gold Star Rd", "Maple St",
  "Orchard Ln", "Skyline Blvd", "Mill Creek Rd", "Birch Ave", "Hickory Ln", "Lakeview Dr",
];

export interface Name { n: string; g: "f" | "m" }
export const FIRST_NAMES: Name[] = [
  { n: "Deb", g: "f" }, { n: "Gary", g: "m" }, { n: "Linda", g: "f" }, { n: "Dale", g: "m" },
  { n: "Sherry", g: "f" }, { n: "Doug", g: "m" }, { n: "Brenda", g: "f" }, { n: "Randy", g: "m" },
  { n: "Pam", g: "f" }, { n: "Terry", g: "m" }, { n: "Carol", g: "f" }, { n: "Rick", g: "m" },
  { n: "Donna", g: "f" }, { n: "Larry", g: "m" }, { n: "Tammy", g: "f" }, { n: "Kevin", g: "m" },
  { n: "Janet", g: "f" }, { n: "Todd", g: "m" }, { n: "Peggy", g: "f" }, { n: "Wayne", g: "m" },
  { n: "Rhonda", g: "f" }, { n: "Chuck", g: "m" }, { n: "Cindy", g: "f" }, { n: "Ron", g: "m" },
  { n: "Marge", g: "f" }, { n: "Duane", g: "m" }, { n: "Lori", g: "f" }, { n: "Bobby", g: "m" },
  { n: "Trish", g: "f" }, { n: "Norm", g: "m" }, { n: "Joyce", g: "f" }, { n: "Stan", g: "m" },
  { n: "Mindy", g: "f" }, { n: "Hank", g: "m" }, { n: "Roxanne", g: "f" }, { n: "Vern", g: "m" },
];

export interface Outfit { name: string; top: number; bottom: number; robe?: boolean; hat?: boolean }
export const OUTFITS: Outfit[] = [
  { name: "purple bathrobe", top: 0x7a3fa0, bottom: 0x7a3fa0, robe: true },
  { name: "orange Bengals jersey", top: 0xe8620f, bottom: 0x222831 },
  { name: "bright yellow raincoat", top: 0xf2d21a, bottom: 0x2a3a52 },
  { name: "red flannel shirt", top: 0xb3201f, bottom: 0x2e3b57 },
  { name: "teal bathrobe", top: 0x1d9a9a, bottom: 0x1d9a9a, robe: true },
  { name: "white tank top", top: 0xe9e9e4, bottom: 0x3a4a6a },
  { name: "lime green hoodie", top: 0x7cc520, bottom: 0x303030 },
  { name: "pink sweatsuit", top: 0xe46fa6, bottom: 0xe46fa6 },
  { name: "blue Buckeyes sweatshirt", top: 0x2754c4, bottom: 0x5a5a5a },
  { name: "brown work jacket", top: 0x7b5230, bottom: 0x3d3a2e },
  { name: "gray tracksuit", top: 0x8d9298, bottom: 0x8d9298 },
  { name: "maroon polo", top: 0x7a1830, bottom: 0xb8a77a },
  { name: "green apron", top: 0x2e8b4a, bottom: 0x2b2b2b },
  { name: "denim overalls", top: 0x3d6aa8, bottom: 0x3d6aa8 },
];
export const SKIN = [0xf1c9a5, 0xd9a577, 0xa8714a, 0x7a4a2e, 0xe8b98f];
export const HAIR = [0x1c1410, 0x4a2f1b, 0x8a6a3a, 0xb8b8b0, 0xd8c27a, 0x7a2a1a];

export const CALL_LINES: { text: string; file: string }[] = [
  { text: "Commander says if you pass a Skyline, grab him a three-way. Over.", file: "call_01" },
  { text: "Command to ground unit. We have your coordinates, and a strong opinion about your parking. Over.", file: "call_02" },
  { text: "Reminder: do not eat the local food. Unless it is a Gold Star coney. Then eat two. Over.", file: "call_03" },
  { text: "Sensors detect a large angry dog behind you. Or a small couch. Hard to tell. Over.", file: "call_04" },
  { text: "Karen from accounting wants to know if the human has a good side. Over.", file: "call_05" },
  { text: "Be advised, the beam is running slow today. It is installing an update. Over.", file: "call_06" },
  { text: "We sent two saucers. One has the good snacks. Do not ask which. Over.", file: "call_07" },
  { text: "Please keep the abductee away from the thermostat. The last one set it to sixty-eight. Over.", file: "call_08" },
];
export const HUNTER_LINE = { text: "Oh, and we forgot to mention. The hunters can smell you. Good luck. Over.", file: "hunters" };

export const GRAB_YELLS = [
  "Put me DOWN! I have a casserole in the oven!", "Is this about the HOA?!", "I KNEW the Hendersons were behind this!",
  "I'm too old for this! Also too young! WHAT IS HAPPENING!", "My sister's gonna be SO mad!", "Do you take Visa?!",
];
export const WRONG_PERSON = [
  "Not them. Wrong human. Command will be furious.", "That's not the one. Put the tractor beam away.", "Wrong abductee. Awkward.",
];
export const FLEE_YELLS = [
  "AAAH! GREEN MAN!", "Oh my gosh oh my gosh!", "Is that the Hendersons' kid?!", "NOPE NOPE NOPE!", "Honey! HONEY! THE LAWN!",
  "I'm calling the HOA!", "It's Bigfoot! In a onesie!", "Not again! I just waxed the car!", "Somebody save the casserole!",
  "I didn't order a UFO!", "I TOLD Doris about those lights!", "This is why I stay indoors!", "Mom?! MOM?!",
  "Is this about the parking ticket?!", "I have a coupon!", "Take Gary! Not me!", "Wait, are you the cable guy?!",
  "My pie! My POOR pie!", "Run, Sparky, run!", "I'm too old for abductions!",
];
export const HOSE_YELLS = [
  "Get off my lawn!", "This is a HOSE and I know how to use it!", "Back, space invader!", "Eat water, Martian!",
  "I've waited years for this!", "Not on my petunias!", "Cool off, buddy!", "Say hello to Mr. Sprinkles!",
  "You'll rust, tin can!", "Hose time!",
];
export const WAVE_LINES = [
  "Evening!", "Nice night for a stroll!", "Take me with you!", "Love the antennae!", "Is that a costume? Love it!",
  "Beam me up, I guess!", "Wave back! Come on!", "Lost, sweetie?", "The Hendersons are on vacation!", "Don't mind me!",
];
export const IDLE_LINES = [
  "Gotta mow this lawn someday.", "Did you hear a noise?", "Why's it so foggy?", "Is it Tuesday?", "I should really clean the gutters.",
  "These crickets are loud tonight.", "Did I leave the oven on?", "Huh. Strange lights over the woods.", "Sparky? Here, boy?",
  "Great night for a grill. If I had a grill.", "Somebody's dog keeps staring at me.", "I could go for a Skyline right now.",
];
export const SHOUT_LINES = [
  "Nobody panic. Everybody panic a little.", "I'm going in. Cover my antennae!", "Does anyone have a plan? Anyone? No?",
  "Hunters! Why is it always hunters?", "Over here! Bring snacks!", "I regret everything. Let's go!",
  "Tell Mom I abducted a guy.", "Remember: act natural. Beep boop.", "That was NOT on the brochure.",
  "Squad, I have a good feeling. (I do not.)", "Who parked the saucer in a no-beam zone?", "I'd like to speak to the manager of Ohio.",
];
export const FIST_LINES = [
  "Hey! HEY! I SEE YOU!", "I'm calling the police!", "Get a job!", "I have a bat! In here!", "Scram, you weirdo!", "My husband's a lawyer!",
];
export const HUNTER_NOTE = { text: "Field note: not every hunter is the same. Some sprint. Some climb. Some are very, very quiet. Over.", file: "note" };
export const HUNTER_HINTS: Record<string, string> = {
  sprinter: "You hear a shriek in the fog. Something out there runs in bursts.",
  creeper: "It's too quiet. Something is creeping up behind you.",
  climber: "Fences won't stop everything out there.",
};

export interface LootDef { id: string; name: string; value: number; color: number }
export const LOOT: LootDef[] = [
  { id: "radio", name: "Police Radio", value: 35, color: 0x2a3a66 },
  { id: "microwave", name: "Microwave", value: 30, color: 0xcfd2d4 },
  { id: "wire", name: "Copper Wire", value: 20, color: 0xc7702f },
  { id: "gnome", name: "Lawn Gnome", value: 15, color: 0xd23a2a },
  { id: "battery", name: "Car Battery", value: 25, color: 0x3a3f46 },
];

export interface UpgradeDef { id: string; name: string; desc: string; max: number; costs: number[] }
export const UPGRADES: UpgradeDef[] = [
  { id: "bio", name: "Longer Bio-sight", desc: "Everyone glows through walls for 1.5 seconds longer.", max: 3, costs: [45, 90, 150] },
  { id: "cool", name: "Quick Recharge", desc: "Bio-sight recharges 3 seconds faster.", max: 3, costs: [45, 90, 150] },
  { id: "legs", name: "Springy Legs", desc: "Sprint faster and for longer.", max: 3, costs: [50, 100, 160] },
  { id: "beam", name: "Deep Beam Flashlight", desc: "Your flashlight throws its beam farther.", max: 3, costs: [35, 70, 120] },
  { id: "pack", name: "Roomier Backpack", desc: "A fifth backpack slot for more loot.", max: 1, costs: [90] },
  { id: "soles", name: "Quiet Soles", desc: "Your scent trail fades faster, so hunters lose you sooner.", max: 3, costs: [55, 110, 170] },
];

export const T = {
  walk: 5.0,
  sprint: 8.4,
  carryMul: 0.75,
  jump: 5.6,
  gravity: 16,
  eye: 1.7,
  radius: 0.42,
  bioDur: 6,
  bioCool: 20,
  fleeNear: 5,
  flashFlee: 14,
  insideTime: 18,
  personRun: 6.2,
  grabRange: 3,
  beamCharge: 20,
  beamOpen: 90,
  beamRadius: 3.4,
  callMinDist: 70,
  hunterTrack: 4.6,
  hunterChase: 6.4,
  hunterCatch: 1.5,
  crumbSpacing: 1.1,
  crumbLife: 46,
  coldTime: 2.5,
};

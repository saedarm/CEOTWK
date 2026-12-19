import * as THREE from "three";
import { Town, makeSky, FOG_COLOR } from "./world";
import { makeTextures, Textures } from "./textures";
import { Person, Hunter, HunterKind, CopCar, LootItem, Saucer, WindowWaver, makeBubble, beamConeMaterial, Crumb } from "./actors";
import { Sound } from "./audio";
import { UI } from "./ui";
import { RNG, randomSeed, clamp, angleDiff, fmtTime } from "./util";
import {
  FIRST_NAMES, OUTFITS, CALL_LINES, HUNTER_LINE, HUNTER_NOTE, HUNTER_HINTS, GRAB_YELLS, WRONG_PERSON, FLEE_YELLS, HOSE_YELLS, WAVE_LINES,
  IDLE_LINES, FIST_LINES, LOOT, LootDef, T, UPGRADES,
} from "./data";
import { SaveState, newSave, fromSave } from "./save";
import { Online } from "./online";

// ---- Tesana SDK (already on the page). A harmless stand-in keeps the game playable if it is missing.
const noop = () => true;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const stub: any = { gameplay: new Proxy({}, { get: () => noop }), track: noop, db: { get: async () => null, set: async () => undefined } };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let tesana: any = (window as any).Tesana ?? stub;
const LEVEL = "abduction";

type Phase = "title" | "playing" | "ending";
interface BeamSite { saucer: Saucer; x: number; z: number; charge: number; open: number; expired: boolean; announced: boolean }

export class Game {
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(74, 1, 0.12, 620);
  ui = new UI();
  sound: Sound | null = null;
  tex!: Textures;
  save: SaveState = newSave();
  container = document.getElementById("game") as HTMLElement;
  canvas!: HTMLCanvasElement;
  sky = makeSky();
  fogSheets: THREE.Mesh[] = [];

  // flashlight
  spot!: THREE.SpotLight;
  flashCone!: THREE.Mesh;
  flashOn = true;

  // world / run
  town!: Town;
  people: Person[] = [];
  target!: Person;
  loot: LootItem[] = [];
  hunters: Hunter[] = [];
  cops: CopCar[] = [];
  beams: BeamSite[] = [];
  ambient!: Saucer;
  bubble = makeBubble();
  crumbs: Crumb[] = [];
  crumbId = 0;
  alert: { x: number; z: number; id: number } | null = null;
  alertCount = 0;
  rng = new RNG(1);

  phase: Phase = "title";
  rid = 0;
  net!: Online;
  tesana: any = tesana; // eslint-disable-line @typescript-eslint/no-explicit-any
  paused = false;
  lockFailed = false;
  hadLock = false;
  ending: { kind: "extracted" | "dead" | "aborted"; t: number; reason?: string } | null = null;
  lastEnd: { kind: "extracted" | "dead" | "aborted"; data: { time: number; loot: LootDef[]; pouch: LootDef | null; scrap: number; best: number; reason?: string; headline?: string; good?: boolean } } | null = null;
  shopFrom: "title" | "end" = "title";

  // player
  px = 0; pz = 0; py = 0; vy = 0; yaw = 0; pitch = 0;
  vx = 0; vz = 0;
  stamina = 1; exhausted = false;
  keys = new Set<string>();
  stepAcc = 0; bob = 0;
  carrying = false;
  pack: (LootDef | null)[] = [];
  pouch: LootDef | null = null;

  // timers
  time = 0; t = 0;
  bioT = 0; bioCool = 0; bioWasReady = true;
  called = false; callT = 0; nextHunterT = 0; hunterLineT = -1; noteT = -1;
  soak = 0; hissT = 0; hoseNear = 999;
  wavers: WindowWaver[] = [];
  hunterKinds: HunterKind[] = [];
  hunterSeq = 0;
  lastTS = "";
  forcedTS = false;
  speech: { el: HTMLElement; get: () => { x: number; y: number; z: number }; t: number; ttl: number }[] = [];
  hideT = 0; coldNote = false;
  lastScareMsg = -10;
  nextCallIdx = 0;
  callOrder: number[] = [];
  growlT = 0;
  memo = new Map<string, string>();
  briefing = { name: "", age: 0, town: "", outfit: "", address: "" };

  async init() {
    this.tex = makeTextures();
    await this.waitForSize();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.canvas = this.renderer.domElement;
    this.container.appendChild(this.canvas);
    this.scene.background = new THREE.Color(FOG_COLOR);
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, 0.021);
    this.scene.add(this.camera);
    this.scene.add(this.sky.mesh);
    this.scene.add(new THREE.HemisphereLight(0x3f6552, 0x101a12, 1.05));
    const moon = new THREE.DirectionalLight(0x6f93b0, 0.35);
    moon.position.set(-60, 120, 40);
    this.scene.add(moon);

    // flashlight
    this.spot = new THREE.SpotLight(0xfff0d6, 260, 64, 0.3, 0.55, 1.2);
    this.spot.position.set(0.18, -0.15, -0.2);
    this.spot.target.position.set(0, -0.15, -10);
    this.spot.castShadow = true;
    this.spot.shadow.mapSize.set(1024, 1024);
    this.spot.shadow.camera.near = 0.4;
    this.spot.shadow.camera.far = 64;
    this.spot.shadow.bias = -0.0006;
    this.spot.shadow.normalBias = 0.04;
    this.camera.add(this.spot, this.spot.target);
    const cg = new THREE.ConeGeometry(Math.tan(0.3) * 30, 30, 28, 1, true);
    cg.translate(0, -15, 0);
    cg.rotateX(Math.PI / 2);
    this.flashCone = new THREE.Mesh(cg, beamConeMaterial(0xfff0d8, 0.3, 30, true));
    this.flashCone.position.set(0.18, -0.15, -0.25);
    this.flashCone.frustumCulled = false;
    this.camera.add(this.flashCone);
    this.scene.add(this.bubble);
    this.bubble.visible = false;
    for (let i = 0; i < 2; i++) {
      const t2 = this.tex.fog.clone();
      t2.needsUpdate = true;
      t2.repeat.set(14, 14);
      const g = new THREE.PlaneGeometry(520, 520);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t2, color: i ? 0x5f8a76 : 0x4a7562, transparent: true, opacity: i ? 0.2 : 0.26, depthWrite: false }));
      m.position.y = i ? 1.5 : 0.55;
      m.renderOrder = 4;
      m.frustumCulled = false;
      this.fogSheets.push(m);
      this.scene.add(m);
    }

    this.bindInput();
    window.addEventListener("resize", () => this.resize());
    this.resize();

    // load progress before the first frame
    try {
      const ready = (window as unknown as { __TESANA_READY__?: Promise<unknown> }).__TESANA_READY__;
      if (ready) {
        const r = await Promise.race([ready, new Promise((res) => setTimeout(() => res(null), 2500))]);
        if (r) tesana = r;
      }
      const saved = await Promise.race([tesana.db.get("save"), new Promise((res) => setTimeout(() => res(null), 2500))]);
      this.save = fromSave(saved);
    } catch { this.save = newSave(); }

    this.tesana = tesana;
    this.net = new Online(this, tesana);
    this.newRun(randomSeed());
    (window as unknown as { __game: Game }).__game = this;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private waitForSize(): Promise<void> {
    return new Promise((res) => {
      const ok = () => this.container.clientWidth >= 2 && this.container.clientHeight >= 2;
      if (ok()) return res();
      const ro = new ResizeObserver(() => { if (ok()) { ro.disconnect(); res(); } });
      ro.observe(this.container);
    });
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (w < 2 || h < 2 || !this.renderer) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.town?.setHaloScale(h * this.renderer.getPixelRatio(), this.camera.fov);
  }

  // ------------------------------------------------------------------ upgrades
  lv(id: string): number { return this.save.upgrades[id] ?? 0; }
  get bioDur() { return T.bioDur + 1.5 * this.lv("bio"); }
  get bioCoolMax() { return T.bioCool - 3 * this.lv("cool"); }
  get sprintSpeed() { return T.sprint + 0.7 * this.lv("legs"); }
  get staminaDrain() { return 0.26 / (1 + 0.18 * this.lv("legs")); }
  get flashLen() { return 30 + 6 * this.lv("beam"); }
  get packCap() { return 4 + this.lv("pack"); }
  get crumbLife() { return T.crumbLife - 9 * this.lv("soles"); }

  // ------------------------------------------------------------------ run setup
  clearRun() {
    if (this.town) {
      this.scene.remove(this.town.group);
      this.town.dispose();
    }
    for (const p of this.people) { this.scene.remove(p.group, p.aura); if (p.stream) this.scene.remove(p.stream.points); }
    for (const w of this.wavers) this.scene.remove(w.group);
    this.wavers = []; this.speech = []; this.ui.clearSpeech();
    for (const l of this.loot) this.scene.remove(l.group);
    for (const h of this.hunters) this.scene.remove(h.group, h.aura);
    for (const c of this.cops) this.scene.remove(c.group);
    for (const b of this.beams) b.saucer.detach(this.scene);
    if (this.ambient) this.ambient.detach(this.scene);
    this.people = []; this.loot = []; this.hunters = []; this.cops = []; this.beams = [];
  }

  newRun(seed: number) {
    this.clearRun();
    this.rid = seed;
    this.net.resetRun();
    this.rng = new RNG(seed);
    const town = new Town(seed, this.tex);
    this.town = town;
    this.scene.add(town.group);
    this.resize();
    const r = this.rng;

    // people
    const names = r.shuffle([...FIRST_NAMES]);
    const targetOutfit = r.pick(OUTFITS);
    const otherOutfits = OUTFITS.filter((o) => o !== targetOutfit);
    const tHouse = r.int(0, town.houses.length - 1);
    let ni = 0;
    town.houses.forEach((h, i) => {
      const n = i === tHouse ? 1 : 1 + (r.chance(0.18) && ni + (town.houses.length - i) < names.length - 1 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const nm = names[ni++ % names.length];
        const isT = i === tHouse && k === 0;
        const p = new Person(nm.n, isT ? r.int(28, 66) : r.int(19, 81), nm.g === "f", isT ? targetOutfit : r.pick(otherOutfits), isT, h, r, k + (r.chance(0.5) ? 1 : 0));
        this.people.push(p);
        this.scene.add(p.group, p.aura);
        if (p.stream) this.scene.add(p.stream.points);
        if (isT) this.target = p;
      }
    });
    this.briefing = {
      name: this.target.name, age: this.target.age, town: town.name, outfit: this.target.outfit.name,
      address: `${this.target.house.number} ${this.target.house.street}`,
    };

    // people watching from windows (some always wave, others only peek out after a scare)
    for (const h of town.houses) {
      if (!h.windows.length) continue;
      let win = h.windows[0], bestClear = -1;
      for (const wd of h.windows) {
        let clear = 99;
        for (const b of town.bushes) clear = Math.min(clear, Math.hypot(b.cx - wd.x, b.cz - wd.z) - b.r);
        if (clear > bestClear) { bestClear = clear; win = wd; }
      }
      const w = new WindowWaver(h, win, this.tex.glow, r.chance(0.35));
      this.wavers.push(w);
      this.scene.add(w.group);
    }

    // loot
    const spots = r.shuffle([...town.lootSpots]).slice(0, 26);
    for (const s of spots) {
      const def = r.pick(LOOT);
      const it = new LootItem(def, s.x, s.y, s.z, this.tex.glow);
      this.loot.push(it);
      this.scene.add(it.group);
    }

    // saucer over the woods
    this.ambient = new Saucer(town.saucerPos.x, town.saucerPos.z, 36, 5.5, this.tex.glow);
    this.ambient.intensity = 0.9; this.ambient.charge = 1;
    this.ambient.attach(this.scene);

    // cop cars wait out of sight until the ship is called
    for (let i = 0; i < 2; i++) {
      const c = new CopCar(town, i === 0 ? 0 : 3, i === 0 ? 0 : 2, this.tex.glow);
      c.deactivate();
      this.cops.push(c);
      this.scene.add(c.group);
    }

    // player
    this.px = town.spawn.x; this.pz = town.spawn.z; this.py = 0; this.vy = 0; this.vx = 0; this.vz = 0;
    this.yaw = Math.atan2(-(town.saucerPos.x - this.px), -(town.saucerPos.z - this.pz));
    this.pitch = 0.05;
    this.stamina = 1; this.exhausted = false;
    this.carrying = false; this.pack = []; this.pouch = null;
    this.crumbs = []; this.crumbId = 0; this.alert = null; this.alertCount = 0;
    this.time = 0; this.bioT = 0; this.bioCool = 0; this.bioWasReady = true;
    this.called = false; this.callT = 0; this.hideT = 0; this.coldNote = false;
    this.soak = 0; this.noteT = -1; this.hunterKinds = []; this.hunterSeq = 0; this.lastTS = ""; this.ui.setSoak(0);
    this.ending = null; this.bubble.visible = false;
    this.callOrder = r.shuffle(CALL_LINES.map((_, i) => i)); this.nextCallIdx = 0;
    this.phase = "title";
    this.ui.hideEnd(); this.ui.hideShop(); this.ui.setHud(false);
    this.ui.clearRadio();
    this.ui.setAlarm(0); this.ui.setDanger(0); this.ui.setDetect(0); this.ui.setLabel(0, 0, "", false);
    this.ui.showHint();
    this.refreshSlots();
    if (this.net.inRoom && !this.net.dropIn) { this.ui.hideTitle(); this.net.onNewTown(); }
    else this.showTitle();
  }

  titleOpts() {
    const n = this.net;
    if (n.inRoom) return { tag: `${n.modeLabel} \u00b7 ${n.count} alien${n.count === 1 ? "" : "s"} online`, leave: () => n.leave() };
    return n.canOffer ? { online: () => n.openLobby() } : {};
  }

  showTitle() {
    this.ui.showTitle(this.briefing, this.save, () => this.begin(), () => this.openShop("title"), this.titleOpts());
  }

  /** after a run in an online room: back to the room, where anyone can start the next town */
  nextRun() {
    if (this.net.inRoom) this.net.dropIn = false;
    this.newRun(randomSeed());
  }

  begin() {
    if (this.phase !== "title") return;
    this.ensureSound();
    this.ui.hideTitle(); this.ui.setHud(true);
    this.yaw = this.town.spawn.yaw;
    this.pitch = 0;
    this.phase = "playing";
    this.time = 0;
    this.requestLock();
    tesana.gameplay.levelStart({ levelId: LEVEL, levelIndex: 0 });
    this.net.onBegin();
    window.setTimeout(() => this.ui.hideHint(), 30000);
    this.ui.radio(`Find ${this.briefing.name}, ${this.briefing.age}. Last seen in a ${this.briefing.outfit}.`, 9000, "Mission");
  }

  ensureSound() {
    if (!this.sound) this.sound = new Sound();
    this.sound.resume();
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === "function") p.catch(() => { this.lockFailed = true; });
    } catch { this.lockFailed = true; }
  }

  // ------------------------------------------------------------------ input
  bindInput() {
    document.addEventListener("pointerlockerror", () => { this.lockFailed = true; });
    document.addEventListener("pointerlockchange", () => {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) { this.hadLock = true; this.paused = false; this.ui.setPause(false); }
      else if (this.phase === "playing" && !this.ending && this.hadLock) { this.paused = true; this.ui.setPause(true); this.keys.clear(); }
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.phase === "playing") { this.paused = true; this.ui.setPause(true); this.keys.clear(); } });
    document.getElementById("hud")!.addEventListener("click", (e) => {
      if (this.paused && (e.target as HTMLElement).closest("#pause")) { this.paused = false; this.ui.setPause(false); this.requestLock(); }
    });
    window.addEventListener("mousemove", (e) => {
      if (this.phase !== "playing" || this.paused) return;
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && !(this.lockFailed && (e.buttons & 1))) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = clamp(this.pitch - e.movementY * 0.0022, -1.5, 1.5);
    });
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (["Space", "ArrowUp", "ArrowDown", "Tab"].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (this.sound) this.sound.resume();
      this.keys.add(e.code);
      this.onKey(e.code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
  }

  onKey(code: string) {
    if (this.net?.handleKey(code)) return;
    if (this.ui.shopOn) { if (code === "Escape" || code === "Enter") this.closeShop(); return; }
    if (this.phase === "title") {
      if (code === "Enter") this.begin();
      else if (code === "KeyR") { if (!this.net?.inRoom) this.newRun(randomSeed()); }
      else if (code === "KeyU") this.openShop("title");
      return;
    }
    if (this.ui.endOn) {
      if (code === "KeyR") this.nextRun();
      else if (code === "KeyU") this.openShop("end");
      return;
    }
    if (this.phase !== "playing" || this.paused) return;
    switch (code) {
      case "KeyF": this.flashOn = !this.flashOn; this.sound?.flash(); break;
      case "KeyQ": this.useBio(); break;
      case "KeyE": this.interact(); break;
      case "KeyC": this.callShip(); break;
      case "KeyV": this.net.ping(); break;
      case "KeyB": this.net.shout(); break;
      case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": this.toPouch(Number(code.slice(5)) - 1); break;
    }
  }

  // ------------------------------------------------------------------ shop
  openShop(from: "title" | "end") {
    this.shopFrom = from;
    this.ui.hideTitle(); this.ui.hideEnd();
    this.renderShop();
  }
  renderShop() {
    this.ui.showShop(this.save, (id) => this.buy(id), () => this.closeShop());
  }
  closeShop() {
    this.ui.hideShop();
    if (this.shopFrom === "end" && this.lastEnd) {
      const e = this.lastEnd;
      e.data.scrap = this.save.scrap;
      this.ui.showEnd(e.kind, e.data, () => this.nextRun(), () => this.openShop("end"), this.net.inRoom);
    } else {
      this.showTitle();
    }
  }
  buy(id: string) {
    const u = UPGRADES.find((x) => x.id === id);
    if (!u) return;
    const lv = this.lv(id);
    if (lv >= u.max) return;
    const cost = u.costs[lv];
    if (this.save.scrap < cost) { this.ensureSound(); this.sound?.denied(); return; }
    this.save.scrap -= cost;
    this.save.upgrades[id] = lv + 1;
    this.persist();
    this.ensureSound();
    this.sound?.buy();
    tesana.track("upgrade_bought", { id, level: lv + 1 });
    this.renderShop();
  }
  persist() { void tesana.db.set("save", this.save); }

  // ------------------------------------------------------------------ abilities
  useBio() {
    if (this.bioT > 0) return;
    if (this.bioCool > 0) { this.sound?.denied(); return; }
    this.bioT = this.bioDur;
    this.sound?.bio();
  }

  visibleFrom = (fx: number, fz: number): boolean => {
    const d = Math.hypot(this.px - fx, this.pz - fz);
    if (this.town.inBush(this.px, this.pz) && d > 2.4) return false;
    return this.town.los(fx, fz, this.px, this.pz);
  };

  interact() {
    if (this.ending) return;
    // target
    const t = this.target;
    const dT = Math.hypot(t.x - this.px, t.z - this.pz);
    // take the target from a squad-mate or rival who is carrying it
    const holder = !this.carrying && t.state === "grabbed" ? this.net.carrierNear() : null;
    if (holder) {
      this.carrying = true;
      this.bubble.visible = true;
      this.sound?.grab();
      this.net.sendGrab();
      this.ui.banner(this.net.mode === "rival" ? `YOU STOLE ${t.name.toUpperCase()}!` : `YOU TOOK ${t.name.toUpperCase()}`, 2400, "#7dffb0");
      this.ui.radio(`${holder.name} lost ${t.name}. Now get to a beam!`, 3500, "Squad");
      return;
    }
    if (!this.carrying && t.state !== "inside" && t.state !== "grabbed" && dT <= T.grabRange) {
      this.carrying = true;
      this.net.sendGrab();
      t.state = "grabbed";
      this.bubble.visible = true;
      this.sound?.grab();
      this.ui.radio(t.name + ': "' + GRAB_YELLS[this.rng.int(0, GRAB_YELLS.length - 1)] + '"', 4200, t.name);
      this.ui.banner(`${t.name.toUpperCase()} CAPTURED`, 2400, "#7dffb0");
      tesana.gameplay.checkpoint({ levelId: LEVEL, name: "target_grabbed" });
      if (!this.called) setTimeout(() => this.ui.radio("Target secured. Press C to call the mothership.", 6000, "Mission"), 1200);
      return;
    }
    // loot
    let best: LootItem | null = null, bd = 2.4;
    for (const l of this.loot) { if (l.taken) continue; const d = Math.hypot(l.x - this.px, l.z - this.pz); if (d < bd) { bd = d; best = l; } }
    if (best) {
      const slot = this.pack.length < this.packCap ? this.pack.length : -1;
      if (slot < 0) { this.ui.banner("BACKPACK FULL", 1400); this.sound?.denied(); return; }
      best.taken = true;
      this.scene.remove(best.group);
      this.pack.push(best.def);
      this.sound?.pickup();
      tesana.track("loot_picked", { kind: best.def.id });
      this.refreshSlots();
      return;
    }
    // wrong person
    for (const p of this.people) {
      if (p === t || p.state === "inside" || p.state === "grabbed") continue;
      if (Math.hypot(p.x - this.px, p.z - this.pz) <= T.grabRange) {
        this.ui.radio(`That's ${p.name}. ${WRONG_PERSON[this.rng.int(0, WRONG_PERSON.length - 1)]}`, 3500, "Mothership", true);
        return;
      }
    }
  }

  toPouch(i: number) {
    if (i >= this.packCap) return;
    const it = this.pack[i];
    if (it) {
      const old = this.pouch;
      this.pouch = it;
      this.pack.splice(i, 1);
      if (old) this.pack.push(old);
      this.sound?.pouch();
      this.ui.radio(`${it.name} is safe in the Specimen Pouch.`, 2500, "Pouch");
    } else if (this.pouch && this.pack.length < this.packCap && i >= this.pack.length) {
      this.pack.push(this.pouch);
      this.pouch = null;
      this.sound?.pouch();
    }
    this.refreshSlots();
  }

  refreshSlots() { this.ui.setSlots(this.pack, this.packCap, this.pouch); }

  callShip() {
    if (this.ending) return;
    if (this.called && this.beams.some((b) => !b.expired)) { this.ui.radio("The saucers are already on their way. Be patient.", 3000, "Mothership", true); this.sound?.denied(); return; }
    // pick two spots at least 70 m away
    const r = this.rng, town = this.town;
    const sites: { x: number; z: number }[] = [];
    for (let tries = 0; tries < 700 && sites.length < 2; tries++) {
      const p = r.chance(0.6) ? town.randomRoadPoint(r) : { x: r.range(-135, 135), z: r.range(-78, 78) };
      const d = Math.hypot(p.x - this.px, p.z - this.pz);
      const maxD = tries < 350 ? 160 : 400;
      if (d < T.callMinDist || d > maxD) continue;
      if (!town.isOpen(p.x, p.z, 4.2)) continue;
      if (sites.length && Math.hypot(p.x - sites[0].x, p.z - sites[0].z) < 45) continue;
      sites.push(p);
    }
    this.applyCall(sites, false);
    this.net.sendCall(sites, this.hunterKinds);
  }

  /** a squad-mate or rival called the ship: same saucers, same trouble for everyone */
  remoteCall(sites: { x: number; z: number }[], by: string, theyWinTie: boolean, kinds: HunterKind[] = []) {
    if (this.phase !== "playing" || this.ending) return;
    if (kinds.length === 4 && this.hunterKinds.length < 4) this.hunterKinds = kinds;
    if (this.called && this.beams.some((b) => !b.expired)) {
      // both pressed C at the same moment: the lower player id's saucers are the real ones
      if (this.callT < 3 && theyWinTie) this.applyCall(sites, true);
      return;
    }
    this.applyCall(sites, false);
    this.ui.radio(`${by} called the mothership! The hunters are coming for everyone.`, 4500, "Squad", true);
  }

  applyCall(sites: { x: number; z: number }[], replaceOnly: boolean) {
    const town = this.town;
    this.called = true; this.callT = 0;
    this.beams.forEach((b) => b.saucer.detach(this.scene));
    this.beams = [];
    for (const s of sites) {
      const sc = new Saucer(s.x, s.z, 30, T.beamRadius, this.tex.glow, 95);
      sc.intensity = 0.15; sc.charge = 0; sc.color.setRGB(1, 0.75, 0.2);
      sc.attach(this.scene);
      this.beams.push({ saucer: sc, x: s.x, z: s.z, charge: 0, open: 0, expired: false, announced: false });
    }
    if (replaceOnly) return;
    this.sound?.callBeep();
    this.sound?.arrive();
    const idx = this.callOrder[this.nextCallIdx++ % this.callOrder.length];
    const line = CALL_LINES[idx];
    void this.say(line.text, line.file);
    this.hunterLineT = 7;
    if (this.hunterKinds.length < 4) this.hunterKinds = ["tracker", ...this.rng.shuffle<HunterKind>(["sprinter", "creeper", "climber"])];
    tesana.gameplay.checkpoint({ levelId: LEVEL, name: "ship_called" });
    // cops start patrolling from the corners furthest from the player
    const corners: [number, number][] = [[0, 0], [3, 0], [0, 2], [3, 2], [1, 1], [2, 1]];
    corners.sort((a, b) => Math.hypot(town.xr[b[0]] - this.px, town.zr[b[1]] - this.pz) - Math.hypot(town.xr[a[0]] - this.px, town.zr[a[1]] - this.pz));
    this.cops.forEach((c, i) => c.activate(corners[i][0], corners[i][1]));
    // hunters pick up the scent
    this.spawnHunter(); this.spawnHunter();
    this.nextHunterT = 22;
  }

  /** online: the player who ran this hunter left, so this game takes it over */
  adoptHunter(idx: number, kind: HunterKind, x: number, z: number) {
    if (this.hunters.some((q) => q.idx === idx)) return;
    const h = new Hunter(x, z, 0, kind);
    h.idx = idx;
    h.startRush(this.px, this.pz);
    this.hunters.push(h);
    this.scene.add(h.group, h.aura);
  }

  /** online: a squad-mate scared the target */
  remoteTargetScare(kind: "hide" | "flee", x?: number, z?: number) {
    if (this.target.state !== "idle" && this.target.state !== "return") return;
    this.forcedTS = true;
    this.target.forceScare(kind, x, z);
  }

  /** a bush in the yard to duck behind, on the far side from whoever scared them */
  findCover(p: Person, fx: number, fz: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, bs = 1e9;
    for (const b of this.town.bushes) {
      if (Math.hypot(b.cx - p.x, b.cz - p.z) > 14) continue;
      let ax = b.cx - fx, az = b.cz - fz;
      const al = Math.hypot(ax, az) || 1;
      ax /= al; az /= al;
      const sx = b.cx + ax * (b.r + 0.6), sz = b.cz + az * (b.r + 0.6);
      if (Math.hypot(sx - fx, sz - fz) < 3.5 || !this.town.isOpen(sx, sz, 0.45)) continue;
      const sc = Math.hypot(sx - p.x, sz - p.z);
      if (sc < bs) { bs = sc; best = { x: sx, z: sz }; }
    }
    return best;
  }

  loseTarget() { this.carrying = false; this.bubble.visible = false; }

  /** online: a squad-mate got the target onto a ship */
  onTeamWin(name: string) {
    this.endedByPeer("extracted", `${name} beamed up with ${this.target.name}. The whole squad wins!`, "Squad Extracted", true);
  }

  /** online: a rival got there first */
  onBeaten(name: string) {
    this.endedByPeer("aborted", `${name} beamed up with ${this.target.name} first. Better luck next town.`, "Race Lost", false);
  }

  private endedByPeer(kind: "extracted" | "aborted", reason: string, headline: string, good: boolean) {
    if (this.phase !== "playing") return;
    if (!this.ending) this.finish(kind, reason, true);
    if (this.lastEnd) { this.lastEnd.data.reason = reason; this.lastEnd.data.headline = headline; this.lastEnd.data.good = good; }
    this.net.skipSpectate();
  }

  async say(text: string, file: string, from = "Mothership") {
    this.ensureSound();
    const dur = this.sound ? await this.sound.radio(file) : 4.5;
    this.ui.radio(text, dur * 1000 + 2800, from);
  }

  /** hunters are shared: in an online room each of the four belongs to one player's game and everyone sees it */
  spawnHunter() {
    if (this.hunterSeq >= 4) return;
    const idx = this.hunterSeq++;
    const kind: HunterKind = this.hunterKinds[idx] ?? "tracker";
    if (!this.net.ownsHunter(idx)) return;
    let h: Hunter | null = null;
    for (let k = this.crumbs.length - 1; k >= 0; k--) {
      const c = this.crumbs[k];
      const d = Math.hypot(c.x - this.px, c.z - this.pz);
      if (d >= 45 && (d >= 62 || !this.town.los(c.x, c.z, this.px, this.pz))) { h = new Hunter(c.x, c.z, c.id + 1, kind); break; }
    }
    if (!h) {
      // step out of the woods nearest to the start of the scent trail
      const ref = this.crumbs.length ? this.crumbs[0] : { x: this.px, z: this.pz };
      let best = -1, bd = 1e9;
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2 + this.rng.range(0, 0.1);
        const x = Math.cos(a) * 205, z = Math.sin(a) * 135;
        if (Math.hypot(x - this.px, z - this.pz) < 70) continue;
        if (this.hunters.some((o) => Math.hypot(o.x - x, o.z - z) < 40)) continue;
        const d = Math.hypot(x - ref.x, z - ref.z);
        if (d < bd) { bd = d; best = a; }
      }
      if (best < 0) best = this.rng.range(0, Math.PI * 2);
      h = new Hunter(Math.cos(best) * 205, Math.sin(best) * 135, 0, kind);
      h.startRush(ref.x, ref.z);
    }
    h.idx = idx;
    this.hunters.push(h);
    this.scene.add(h.group, h.aura);
    if (kind !== "creeper") this.sound?.growl();
    if (kind !== "tracker") window.setTimeout(() => { if (this.phase === "playing" && !this.ending) this.ui.radio(HUNTER_HINTS[kind], 4500, "Instinct", true); }, 3500);
  }

  // ------------------------------------------------------------------ main frame
  frame(dt: number) {
    this.t += dt;
    const t = this.t;
    this.town.update(t, dt, this.camera);
    this.sound?.update(dt);
    this.net.update(dt);
    this.ambient.update(t, dt);
    this.sky.mesh.position.copy(this.camera.position);
    this.fogSheets.forEach((m, i) => {
      m.position.x = this.camera.position.x; m.position.z = this.camera.position.z;
      const mp = (m.material as THREE.MeshBasicMaterial).map!;
      mp.offset.set(this.camera.position.x / 520 * 14 + t * 0.004 * (i ? -1 : 1), -this.camera.position.z / 520 * 14 + t * 0.003);
    });
    (this.bubble.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    for (const l of this.loot) if (!l.taken) l.update(t);

    if (this.paused) { this.render(); return; }

    const playing = this.phase === "playing" && !this.ending;
    if (playing) { this.time += dt; this.updatePlayer(dt); }
    else if (this.ending) this.updateEnding(dt);
    else this.titleCamera(dt);

    this.updateActors(dt, playing);
    if (playing) { this.updateBeams(dt); this.updateTrail(dt); this.updateHud(dt); }
    this.updateFlashVisual();
    this.render();
  }

  render() { this.renderer.render(this.scene, this.camera); }

  titleCamera(dt: number) {
    this.yaw += dt * 0.03;
    this.camera.position.set(this.px, 1.7, this.pz);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }

  updateFlashVisual() {
    const spec = this.net.spectating;
    const on = spec ? this.net.specFlash : this.flashOn && this.phase !== "title" && !(this.ending && this.ending.kind === "dead");
    const len = this.flashLen;
    const wet = this.soak > 0 && Math.sin(this.t * 41) + Math.sin(this.t * 17) > 0.2;
    const lit = on && !wet;
    this.spot.intensity = lit ? 260 : 0;
    this.spot.distance = len + 34;
    this.flashCone.visible = lit;
    const s = len / 30;
    this.flashCone.scale.set(s, s, s);
  }

  updatePlayer(dt: number) {
    const k = this.keys;
    const fwdIn = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const rightIn = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    const moving = fwdIn !== 0 || rightIn !== 0;
    const wantSprint = (k.has("ShiftLeft") || k.has("ShiftRight")) && moving;
    if (this.exhausted && this.stamina > 0.3) this.exhausted = false;
    const sprinting = wantSprint && !this.exhausted && this.stamina > 0;
    if (sprinting) { this.stamina -= this.staminaDrain * dt; if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; } }
    else this.stamina = Math.min(1, this.stamina + 0.17 * dt);

    let speed = sprinting ? this.sprintSpeed : T.walk;
    if (this.carrying) speed *= T.carryMul;
    if (this.soak > 0) { speed *= 0.78; this.soak = Math.max(0, this.soak - dt); }
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let dx = fx * fwdIn + rx * rightIn, dz = fz * fwdIn + rz * rightIn;
    const dl = Math.hypot(dx, dz);
    if (dl > 0) { dx /= dl; dz /= dl; }
    const onGround = this.py <= 0.001;
    const accel = onGround ? 14 : 3;
    this.vx += (dx * speed - this.vx) * Math.min(1, accel * dt);
    this.vz += (dz * speed - this.vz) * Math.min(1, accel * dt);
    if (onGround && k.has("Space")) { this.vy = T.jump; this.sound?.jump(); }
    this.vy -= T.gravity * dt;
    this.py = Math.max(0, this.py + this.vy * dt);
    if (this.py === 0 && this.vy < 0) this.vy = 0;

    const ox = this.px, oz = this.pz;
    const p = { x: this.px + this.vx * dt, z: this.pz + this.vz * dt };
    this.town.collide(p, T.radius, this.py);
    for (const c of this.cops) if (c.active) c.pushOut(p, T.radius);
    this.px = p.x; this.pz = p.z;
    const moved = Math.hypot(this.px - ox, this.pz - oz);
    if (onGround && moved > 0) {
      this.stepAcc += moved;
      this.bob += moved * 1.6;
      const stride = sprinting ? 2.5 : 2.0;
      if (this.stepAcc > stride) { this.stepAcc = 0; this.sound?.step(sprinting); }
    }
    this.camera.position.set(this.px, T.eye + this.py + Math.sin(this.bob) * 0.04 * (moved > 0 ? 1 : 0), this.pz);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }

  updateEnding(dt: number) {
    const e = this.ending!;
    e.t += dt;
    if (this.net.spectating) return; // watching a squad-mate: the online layer drives the camera
    if (e.kind !== "dead") {
      this.camera.position.y += dt * 5;
      this.ui.setAlarm(0);
      this.camera.rotation.set(Math.min(0.9, this.pitch + e.t * 0.3), this.yaw + e.t * 0.5, 0, "YXZ");
    } else {
      this.camera.position.y = Math.max(0.35, this.camera.position.y - dt * 3);
      this.camera.rotation.z += dt * 0.8;
      this.ui.setDanger(1);
    }
    if (e.t > 2.0 && !this.ui.endOn && this.lastEnd && !this.net.spectating) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.ui.setSpec("");
      this.ui.showEnd(this.lastEnd.kind, this.lastEnd.data, () => this.nextRun(), () => this.openShop("end"), this.net.inRoom);
      this.shopFrom = "end";
    }
  }

  // ------------------------------------------------------------------ actors
  updateActors(dt: number, playing: boolean) {
    const t = this.t;
    const fdx = -Math.sin(this.yaw), fdz = -Math.cos(this.yaw);
    const pLive = this.phase !== "title";
    // the other aliens in an online room: neighbors notice whichever alien is closest to them
    const others = this.net.aliens().map((a) => ({
      id: a.id as string | null, hidden: !!this.town.inBush(a.x, a.z), x: a.x, z: a.z, fdx: -Math.sin(a.yaw), fdz: -Math.cos(a.yaw), fl: a.fl,
      see: (fx: number, fz: number) => (this.town.inBush(a.x, a.z) && Math.hypot(a.x - fx, a.z - fz) > 2.4 ? false : this.town.los(fx, fz, a.x, a.z)),
    }));
    for (const p of this.people) {
      if (p.state === "grabbed") continue;
      let foc: (typeof others)[number] | null = null;
      if (others.length) {
        let best = Math.hypot(p.x - this.px, p.z - this.pz);
        for (const o of others) { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d < best) { best = d; foc = o; } }
      }
      p.update({
        t, dt, px: foc ? foc.x : this.px, pz: foc ? foc.z : this.pz,
        flashOn: foc ? foc.fl : this.flashOn && pLive && !this.ending, fdx: foc ? foc.fdx : fdx, fdz: foc ? foc.fdz : fdz, flashRange: this.flashLen,
        canSeePlayer: foc ? foc.see : this.visibleFrom, town: this.town,
        onScare: (q) => {
          const d = Math.hypot(q.x - this.px, q.z - this.pz);
          if (d < 40) this.sound?.scare(q.female);
          this.neighborSay(q, FLEE_YELLS);
        },
        speak: (q, kind) => this.neighborSay(q, kind === "hose" ? HOSE_YELLS : IDLE_LINES),
        onHose: (q) => { this.hoseNear = Math.min(this.hoseNear, Math.hypot(q.x - this.px, q.z - this.pz)); },
        cover: (q, fx, fz) => this.findCover(q, fx, fz),
        onSoak: () => {
          if (foc) return; // the spray hit a squad-mate, not us
          if (this.soak <= 0) { this.sound?.splash(); this.ui.banner("SOAKED! SLOWER, FLASHLIGHT FLICKERING", 2000, "#8ccaff"); }
          this.soak = 4.5;
        },
        onInside: (q) => { if (Math.hypot(q.x - this.px, q.z - this.pz) < 35) this.sound?.door(); },
      });
    }
    // the target's dash for cover is shared with the squad
    const ts = this.target.state;
    if (ts !== this.lastTS) {
      if (!this.forcedTS && (ts === "hide" || ts === "flee")) this.net.sendTarget(ts, this.target.hideSpot);
      this.lastTS = ts; this.forcedTS = false;
    }
    // garden hose hiss
    this.hissT -= dt;
    if (this.hoseNear < 30 && this.hissT <= 0) { this.sound?.hiss(clamp(1 - this.hoseNear / 30, 0.1, 1)); this.hissT = 0.22; }
    this.hoseNear = 999;
    // people at windows
    const inside = new Set<number>();
    for (const p of this.people) if (p.state === "inside") inside.add(p.house.id);
    for (const w of this.wavers) {
      const fist = inside.has(w.house.id);
      const show = w.permanent || fist;
      const d = Math.hypot(w.x - this.px, w.z - this.pz);
      const nearMe = d < 22 && this.town.los(this.px, this.pz, w.x, w.z);
      const nearOther = others.some((o) => Math.hypot(w.x - o.x, w.z - o.z) < 22 && this.town.los(o.x, o.z, w.x, w.z));
      const near = show && pLive && (nearMe || nearOther);
      if (w.update(t, dt, show, fist, near)) this.speakAt(() => ({ x: w.x, y: 2.3, z: w.z }), (fist ? FIST_LINES : WAVE_LINES), d);
    }
    this.updateSpeech(dt);
    this.ui.setSoak(this.soak / 2.5);
    // grabbed target floats in the bubble
    if (this.carrying && !this.ending?.kind) this.floatTarget(t);
    else if (this.carrying) this.floatTarget(t);
    // loot is never inside hunters; hunters:
    if (this.called && playing) {
      this.callT += dt;
      if (this.hunterLineT > 0) { this.hunterLineT -= dt; if (this.hunterLineT <= 0) { void this.say(HUNTER_LINE.text, HUNTER_LINE.file); this.noteT = 9; } }
      if (this.noteT > 0) { this.noteT -= dt; if (this.noteT <= 0) void this.say(HUNTER_NOTE.text, HUNTER_NOTE.file); }
      this.nextHunterT -= dt;
      if (this.nextHunterT <= 0 && this.hunterSeq < 4) { this.spawnHunter(); this.nextHunterT = 22; }
    }
    const hidden = !!this.town.inBush(this.px, this.pz);
    let nearest = 999, nearestLoud = 999;
    let caught = false;
    for (const h of this.hunters) {
      // a hunter chases the closest alien it can see (you or a squad-mate); with nobody in sight it follows your scent
      let fx = this.px, fz = this.pz, fHidden = hidden, fSee = this.visibleFrom, fId: string | null = null;
      if (others.length) {
        const dMe = Math.hypot(h.x - this.px, h.z - this.pz);
        let best = dMe < 24 && this.visibleFrom(h.x, h.z) ? dMe : 1e9;
        for (const o of others) {
          const od = Math.hypot(h.x - o.x, h.z - o.z);
          if (od < 24 && od < best && o.see(h.x, h.z)) { best = od; fx = o.x; fz = o.z; fHidden = o.hidden; fSee = o.see; fId = o.id; }
        }
      }
      const hit = h.update({
        dt, t, px: fx, pz: fz, playerHidden: fHidden, town: this.town, canSee: fSee, crumbs: this.crumbs, alert: this.alert,
      });
      const d = Math.hypot(h.x - this.px, h.z - this.pz);
      if (hit && fId) this.net.snag(fId);
      this.net.noteHunter(h);
      for (const e of h.events) {
        if (e === "shriek") this.sound?.screech(clamp(1.1 - d / 80, 0.1, 1));
        else if (e === "lunge") this.sound?.whoosh(clamp(1.2 - d / 15, 0.15, 1));
        else if (e === "climb") this.sound?.thud(clamp(1.1 - d / 40, 0.1, 1));
        this.net.queueHunterEvent(h.idx, e);
      }
      h.events.length = 0;
      if (h.kind === "creeper") { if (d < 11) nearest = Math.min(nearest, d + 4); } // creepers make no warning noise until they are close
      else { nearest = Math.min(nearest, d); nearestLoud = Math.min(nearestLoud, d); }
      if (hit && playing && !fId) caught = true;
    }
    // hunters run by squad-mates still make you nervous
    for (const h of this.net.remoteHunters()) {
      const d = Math.hypot(h.x - this.px, h.z - this.pz);
      if (h.kind === "creeper") { if (d < 11) nearest = Math.min(nearest, d + 4); }
      else { nearest = Math.min(nearest, d); nearestLoud = Math.min(nearestLoud, d); }
    }
    if (caught) this.finish("dead", "A hunter caught your scent");
    // police
    let nearCop = 999, detect = 0;
    for (const c of this.cops) {
      if (!c.active) continue;
      const lock = c.update(dt, t, this.px, this.pz, hidden || !playing, this.visibleFrom);
      nearCop = Math.min(nearCop, Math.hypot(c.x - this.px, c.z - this.pz));
      detect = Math.max(detect, c.detect);
      if (lock && playing) this.onSpotted(c);
    }
    // audio + danger
    const threat = (this.hunters.length || this.net.remoteHunters().length) && playing ? clamp(1 - (nearest - 6) / 34, 0, 1) : 0;
    this.sound?.setThreat(threat);
    if (playing) { this.ui.setDanger(threat * 0.6); this.ui.setDetect(detect / 1.0); }
    if (playing && this.hunters.length && nearestLoud < 30) {
      this.growlT -= dt;
      if (this.growlT <= 0) { this.sound?.growl(); this.growlT = 3 + Math.random() * 3; }
    }
    this.sound?.setSiren(this.cops.some((c) => c.active) ? clamp(1 - nearCop / 120, 0, 1) : 0);
    // bio-sight display
    this.updateBio(dt);
  }

  floatTarget(t: number) {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const bx = this.px + rx * 1.35 + fx * 2.4, bz = this.pz + rz * 1.35 + fz * 2.4;
    const by = 1.2 + this.py + Math.sin(t * 2.1) * 0.1;
    this.target.x = bx; this.target.z = bz;
    this.target.updateGrabbed(t, bx, by, bz, this.yaw);
    this.bubble.position.set(bx, by, bz);
    this.bubble.scale.setScalar(0.8 + Math.sin(t * 3) * 0.03);
  }

  neighborSay(p: Person, pool: string[]) {
    if (p.state === "inside") return;
    this.speakAt(() => ({ x: p.x, y: 2.15, z: p.z }), pool, Math.hypot(p.x - this.px, p.z - this.pz));
  }

  speakAt(get: () => { x: number; y: number; z: number }, pool: string[], dist: number) {
    if (dist > 30 || this.speech.length >= 3 || this.phase !== "playing") return;
    const text = pool[Math.floor(Math.random() * pool.length)];
    this.speech.push({ el: this.ui.makeSpeech(text), get, t: 0, ttl: 2.6 + text.length * 0.045 });
  }

  updateSpeech(dt: number) {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const v = new THREE.Vector3();
    for (let i = this.speech.length - 1; i >= 0; i--) {
      const s = this.speech[i];
      s.t += dt;
      if (s.t > s.ttl) { s.el.remove(); this.speech.splice(i, 1); continue; }
      const p = s.get();
      v.set(p.x, p.y, p.z).project(this.camera);
      const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      s.el.style.opacity = on ? (s.t > s.ttl - 0.4 ? "0" : "1") : "0";
      s.el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
      s.el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
    }
  }

  onSpotted(c: CopCar) {
    this.alertCount++;
    this.alert = { x: this.px, z: this.pz, id: this.alertCount };
    this.sound?.alert();
    this.ui.banner("SPOTTED! HUNTERS ALERTED", 2800);
    this.ui.setAlarm(1);
    this.ui.radio("Suspect sighted! All units, converge on my location!", 4000, "Police Radio", true);
    tesana.track("spotted_by_police", { count: this.alertCount });
    void c;
  }

  updateBio(dt: number) {
    const t = this.t;
    if (this.bioT > 0) {
      this.bioT -= dt;
      if (this.bioT <= 0) { this.bioT = 0; this.bioCool = this.bioCoolMax; this.bioWasReady = false; this.sound?.bioEnd(); }
    } else if (this.bioCool > 0) {
      this.bioCool -= dt;
      if (this.bioCool <= 0) { this.bioCool = 0; this.sound?.ready(); }
    }
    const on = this.bioT > 0 && this.phase !== "title";
    const pulse = 0.4 + 0.2 * Math.sin(t * 6);
    for (const p of this.people) {
      p.aura.visible = on;
      if (on) {
        const a = p.auraPos();
        p.aura.position.set(a.x, 0.95, a.z);
        p.auraMat.opacity = pulse + (p.isTarget ? 0.25 : 0);
        p.aura.scale.setScalar(p.isTarget ? 1.15 + 0.1 * Math.sin(t * 8) : 1);
        if (p.state === "grabbed") p.aura.position.set(p.x, 1.4 + this.py, p.z);
      }
    }
    for (const h of this.hunters) {
      h.aura.visible = on;
      if (on) h.aura.position.set(h.x, 1.7, h.z);
    }
    // target label
    const tg = this.target;
    if (on && tg.state !== "grabbed") {
      const a = tg.auraPos();
      const v = new THREE.Vector3(a.x, 2.3, a.z);
      const d = Math.hypot(a.x - this.px, a.z - this.pz);
      v.project(this.camera);
      const w = this.container.clientWidth, h = this.container.clientHeight;
      let sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
      if (v.z > 1) { sx = w - sx; sy = h * 0.5; }
      const edge = v.z > 1 || sx < 50 || sx > w - 50 || sy < 70 || sy > h - 70;
      sx = clamp(sx, 70, w - 70); sy = clamp(sy, 80, h - 90);
      this.ui.setLabel(sx, sy, `${edge ? (sx < w / 2 ? "◄ " : "") : ""}${tg.name} — ${Math.round(d)} m${edge && sx >= w / 2 ? " ►" : ""}`, true);
    } else this.ui.setLabel(0, 0, "", false);
  }

  // ------------------------------------------------------------------ trail
  updateTrail(dt: number) {
    const last = this.crumbs[this.crumbs.length - 1];
    const moving = Math.hypot(this.vx, this.vz) > 0.4;
    if (!last || Math.hypot(last.x - this.px, last.z - this.pz) >= T.crumbSpacing) {
      if (moving || !last) this.crumbs.push({ x: this.px, z: this.pz, t: this.time, id: this.crumbId++ });
    }
    while (this.crumbs.length && this.time - this.crumbs[0].t > this.crumbLife) this.crumbs.shift();
    // hiding in a bush lets the scent go cold
    const inB = !!this.town.inBush(this.px, this.pz);
    if (inB && !moving) {
      this.hideT += dt;
      if (this.hideT > T.coldTime && this.crumbs.length > 0) {
        this.crumbs.length = 0;
        if (this.hunters.length) this.ui.radio("Your scent trail has gone cold. Stay quiet.", 3200, "Instinct");
      }
    } else if (moving) this.hideT = 0;
  }

  // ------------------------------------------------------------------ beams
  updateBeams(dt: number) {
    let anyCharging = false, chargeP = 0, chargeD = 999;
    for (const b of this.beams) {
      b.saucer.update(this.t, dt);
      if (b.expired) { b.saucer.intensity = Math.max(0, b.saucer.intensity - dt * 0.5); continue; }
      if (b.charge < 1) {
        b.charge = Math.min(1, b.charge + dt / T.beamCharge);
        b.saucer.charge = b.charge;
        b.saucer.intensity = 0.2 + 0.5 * b.charge;
        b.saucer.color.setRGB(1 - 0.7 * b.charge, 0.75 + 0.25 * b.charge, 0.2 + 0.4 * b.charge);
        anyCharging = true;
        const d = Math.hypot(b.x - this.px, b.z - this.pz);
        if (d < chargeD) { chargeD = d; chargeP = b.charge; }
        if (b.charge >= 1) {
          b.saucer.intensity = 1.2;
          if (!b.announced) {
            b.announced = true;
            this.sound?.charged();
            this.ui.banner("BEAM CHARGED", 2200, "#7dffb0");
          }
        }
      } else {
        b.open += dt;
        b.saucer.intensity = 1.0 + 0.2 * Math.sin(this.t * 6);
        if (b.open > T.beamOpen) {
          b.expired = true;
          b.saucer.targetAlt = 140;
          this.ui.radio("A saucer got bored and left.", 3500, "Mothership", true);
          if (this.beams.every((x) => x.expired)) {
            this.called = false;
            this.ui.radio("Both saucers left. Press C to call again.", 5000, "Mothership", true);
          }
        }
      }
      // stepping into the beam
      const d = Math.hypot(b.x - this.px, b.z - this.pz);
      if (b.charge >= 1 && d < T.beamRadius - 0.2 && !this.ending) {
        this.finish(this.carrying ? "extracted" : "aborted");
        return;
      }
    }
    this.sound?.setCharge(chargeP, anyCharging && chargeD < 150);
  }

  // ------------------------------------------------------------------ end of run
  finish(kind: "extracted" | "dead" | "aborted", reason?: string, remote = false) {
    if (this.ending) return;
    this.ending = { kind, t: 0, reason };
    this.net.onFinish(kind, remote);
    const time = this.time;
    if (kind === "extracted") { tesana.gameplay.levelComplete({ levelId: LEVEL }); this.sound?.extract(); }
    else if (kind === "aborted") { tesana.gameplay.levelFail(LEVEL, remote ? "beaten_by_rival" : "bailed_out"); this.sound?.extract(); }
    else {
      tesana.gameplay.death({ levelId: LEVEL, x: this.px, y: this.pz, name: "hunter" });
      tesana.gameplay.levelFail(LEVEL, "caught_by_hunter");
      this.sound?.death();
    }
    const pack = this.pack.filter((x): x is LootDef => !!x);
    const delivered: LootDef[] = kind === "dead" ? (this.pouch ? [this.pouch] : []) : [...pack, ...(this.pouch ? [this.pouch] : [])];
    for (const l of delivered) { this.save.counts[l.id] = (this.save.counts[l.id] ?? 0) + 1; this.save.scrap += l.value; }
    this.save.runs++;
    if (kind === "extracted") {
      this.save.extractions++;
      if (this.save.bestTime <= 0 || time < this.save.bestTime) this.save.bestTime = time;
    }
    if (kind === "dead") this.save.deaths++;
    this.persist();
    this.sound?.setThreat(0); this.sound?.setCharge(0, false); this.sound?.setSiren(0);
    this.ui.setDetect(0); this.ui.setLabel(0, 0, "", false);
    this.lastEnd = {
      kind,
      data: { time, loot: kind === "dead" ? pack : pack, pouch: this.pouch, scrap: this.save.scrap, best: this.save.bestTime, reason },
    };
  }

  // ------------------------------------------------------------------ HUD
  setIf(key: string, val: string, fn: () => void) {
    if (this.memo.get(key) !== val) { this.memo.set(key, val); fn(); }
  }

  updateHud(dt: number) {
    const tg = this.target;
    const b = this.briefing;
    const status = this.carrying
      ? (this.called ? (this.beams.some((x) => x.charge >= 1 && !x.expired) ? "Run into the green beam!" : "Hold out until a beam charges") : "Call the mothership [C]")
      : tg.state === "grabbed" && this.net.carrier ? `${this.net.peerName(this.net.carrier)} has ${tg.name}. ${this.net.mode === "rival" ? "Take them back [E]" : "Stay close and cover them"}`
      : tg.state === "inside" ? `${tg.name} ducked inside. Wait for them to come out` : `Find ${tg.name}, then grab with [E]`;
    this.setIf("obj", `${b.name}|${status}|${fmtTime(this.time)}`, () =>
      this.ui.setObjective(`Find ${b.name}, ${b.age}`, `${b.town} · ${b.outfit} · ${b.address}`, status, `Time ${fmtTime(this.time)}`));

    // nearest beam
    let nb: BeamSite | null = null, nd = 1e9;
    for (const be of this.beams) {
      if (be.expired) continue;
      const d = Math.hypot(be.x - this.px, be.z - this.pz);
      if (d < nd) { nd = d; nb = be; }
    }
    if (nb) {
      const dx = nb.x - this.px, dz = nb.z - this.pz;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const ang = (Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz) * 180) / Math.PI;
      const st = nb.charge < 1 ? `Charging ${Math.round(nb.charge * 100)}%` : `Open - closes in ${Math.max(0, Math.ceil(T.beamOpen - nb.open))}s`;
      this.setIf("beam", `${Math.round(nd)}|${st}|${Math.round(ang / 3)}`, () => this.ui.setBeam(`${Math.round(nd)} m`, st, ang, `${Math.round(nd)} m`));
    } else this.setIf("beam", "none", () => this.ui.setBeam("No signal", "Press C to call the ship", null, ""));

    // bio-sight
    if (this.bioT > 0) this.setIf("bio", `a${Math.ceil(this.bioT * 4)}`, () => this.ui.setBio("active", this.bioT / this.bioDur, `Active ${this.bioT.toFixed(1)}s`));
    else if (this.bioCool > 0) this.setIf("bio", `c${Math.ceil(this.bioCool * 2)}`, () => this.ui.setBio("cool", 1 - this.bioCool / this.bioCoolMax, `Recharging ${Math.ceil(this.bioCool)}s`));
    else this.setIf("bio", "ready", () => this.ui.setBio("ready", 1, "Ready"));

    this.setIf("stam", String(Math.round(this.stamina * 50)), () => this.ui.setStamina(this.stamina));
    this.refreshSlotsIfChanged();

    // alarm fade
    const al = parseFloat(this.memo.get("alarm") ?? "0");
    const na = Math.max(0, al - dt * 0.7);
    if (al > 0 || this.alert) { this.memo.set("alarm", String(na)); this.ui.setAlarm(na); }
    const inBush = !!this.town.inBush(this.px, this.pz);
    const blocked = this.cops.some((c) => c.active && c.blocked);
    this.ui.setCover(inBush || blocked, blocked && !inBush ? "Out of the spotlight" : "In cover");

    // look tag + prompts
    let tag = "";
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    for (const p of this.people) {
      if (p.state === "inside" || p.state === "grabbed") continue;
      const dx = p.x - this.px, dz = p.z - this.pz, d = Math.hypot(dx, dz);
      if (d > 16 || d < 0.5) continue;
      if ((dx * fx + dz * fz) / d < 0.985) continue;
      if (!this.town.los(this.px, this.pz, p.x, p.z)) continue;
      tag = `${p.name}, ${p.age}`;
      break;
    }
    this.ui.setTag(tag);
    let prompt = "";
    const dT = Math.hypot(tg.x - this.px, tg.z - this.pz);
    const holderNear = !this.carrying && tg.state === "grabbed" ? this.net.carrierNear() : null;
    if (holderNear) prompt = `[E] ${this.net.mode === "rival" ? "Steal" : "Take"} ${tg.name} from ${holderNear.name}`;
    else if (!this.carrying && tg.state !== "inside" && tg.state !== "grabbed" && dT <= T.grabRange) prompt = `[E] Grab ${tg.name}`;
    else {
      let best: LootItem | null = null, bd = 2.4;
      for (const l of this.loot) { if (l.taken) continue; const d = Math.hypot(l.x - this.px, l.z - this.pz); if (d < bd) { bd = d; best = l; } }
      if (best) prompt = this.pack.length < this.packCap ? `[E] Take ${best.def.name}` : "Backpack full";
      else {
        for (const be of this.beams) if (!be.expired && be.charge < 1 && Math.hypot(be.x - this.px, be.z - this.pz) < T.beamRadius) prompt = `Beam charging ${Math.round(be.charge * 100)}%`;
      }
    }
    this.ui.setPrompt(prompt);
  }

  private lastSlotsKey = "";
  refreshSlotsIfChanged() {
    const k = this.pack.map((x) => x?.id).join(",") + "|" + (this.pouch?.id ?? "") + "|" + this.packCap;
    if (k !== this.lastSlotsKey) { this.lastSlotsKey = k; this.refreshSlots(); }
  }
}

new Game().init();

import * as THREE from "three";
import { Town, HouseInfo } from "./world";
import { Outfit, LootDef, T, SKIN, HAIR } from "./data";
import { RNG, angleDiff } from "./util";

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const sphGeo = new THREE.SphereGeometry(1, 14, 10);
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, rough = 0.85, emissive = 0x000000): THREE.MeshStandardMaterial {
  const k = `${color}/${rough}/${emissive}`;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, emissive }); matCache.set(k, m); }
  return m;
}
function part(geo: THREE.BufferGeometry, m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh {
  const me = new THREE.Mesh(geo, m);
  me.scale.set(sx, sy, sz);
  me.position.set(x, y, z);
  me.castShadow = true;
  return me;
}

// ------------------------------------------------------------------ people
interface Human { group: THREE.Group; legL: THREE.Group; legR: THREE.Group; armL: THREE.Group; armR: THREE.Group; head: THREE.Mesh }

function buildHuman(o: { top: number; bottom: number; skin: number; hair: number; robe: boolean; hat: boolean; female: boolean; scale: number }): Human {
  const g = new THREE.Group();
  const skin = mat(o.skin, 0.7), top = mat(o.top, 0.9), bot = mat(o.bottom, 0.9);
  const mkLeg = (x: number) => {
    const p = new THREE.Group(); p.position.set(x, 0.88, 0);
    p.add(part(boxGeo, bot, 0.17, 0.86, 0.2, 0, -0.43, 0));
    p.add(part(boxGeo, mat(0x1a1a1a), 0.19, 0.1, 0.3, 0, -0.84, 0.05));
    g.add(p); return p;
  };
  const mkArm = (x: number) => {
    const p = new THREE.Group(); p.position.set(x, 1.43, 0);
    p.add(part(boxGeo, top, 0.11, 0.5, 0.13, 0, -0.24, 0));
    p.add(part(boxGeo, skin, 0.09, 0.14, 0.1, 0, -0.55, 0));
    g.add(p); return p;
  };
  const legL = mkLeg(-0.11), legR = mkLeg(0.11), armL = mkArm(-0.29), armR = mkArm(0.29);
  g.add(part(boxGeo, top, 0.46, 0.62, 0.27, 0, 1.17, 0));
  if (o.robe) g.add(part(boxGeo, top, 0.54, 0.7, 0.36, 0, 0.7, 0));
  const head = part(sphGeo, skin, 0.13, 0.15, 0.14, 0, 1.62, 0);
  g.add(head);
  if (o.hat) {
    g.add(part(boxGeo, mat(0x2c3e5a), 0.3, 0.09, 0.34, 0, 1.73, 0.04));
    g.add(part(boxGeo, mat(0x2c3e5a), 0.28, 0.1, 0.26, 0, 1.76, 0));
  } else {
    g.add(part(sphGeo, mat(o.hair, 0.95), 0.145, 0.1, 0.15, 0, 1.69, -0.01));
    if (o.female) g.add(part(boxGeo, mat(o.hair, 0.95), 0.27, 0.34, 0.1, 0, 1.55, -0.1));
  }
  g.scale.setScalar(o.scale);
  return { group: g, legL, legR, armL, armR, head };
}

export interface PersonCtx {
  t: number; dt: number;
  px: number; pz: number;
  flashOn: boolean; fdx: number; fdz: number; flashRange: number;
  canSeePlayer: (x: number, z: number) => boolean;
  town: Town;
  onScare: (p: Person) => void;
  onInside: (p: Person) => void;
  speak: (p: Person, kind: "idle" | "hose") => void;
  onHose: (p: Person) => void;
  onSoak: (p: Person) => void;
  cover: (p: Person, fromX: number, fromZ: number) => { x: number; z: number } | null;
}

export type PersonState = "idle" | "flee" | "inside" | "return" | "grabbed" | "hose" | "hide";

const auraGeo = new THREE.CapsuleGeometry(0.3, 1.15, 4, 10);

export class Person {
  group = new THREE.Group();
  aura: THREE.Mesh;
  auraMat: THREE.MeshBasicMaterial;
  state: PersonState = "idle";
  x: number; z: number; yaw: number;
  spot: { x: number; z: number };
  timer = 0;
  private human: Human;
  private phase = Math.random() * 10;
  private wander: { x: number; z: number } | null = null;
  private pause = Math.random() * 3;
  private stuck = 0;
  private scared = 0;
  hoser = false;
  stream: HoseStream | null = null;
  private hoseT = 0;
  private lostAim = 0;
  private speakCd = 5 + Math.random() * 12;
  private hoseMesh: THREE.Mesh | null = null;
  hideSpot: { x: number; z: number } | null = null;
  private crouched = false;
  private hideT = 0;
  private bolts = false;

  constructor(public name: string, public age: number, public female: boolean, public outfit: Outfit, public isTarget: boolean, public house: HouseInfo, rng: RNG, spotIndex?: number) {
    this.human = buildHuman({
      top: outfit.top, bottom: outfit.bottom, skin: rng.pick(SKIN), hair: rng.pick(HAIR),
      robe: !!outfit.robe, hat: rng.chance(0.15), female, scale: rng.range(0.93, 1.07),
    });
    this.group.add(this.human.group);
    this.spot = spotIndex !== undefined ? house.spots[spotIndex % house.spots.length] : rng.pick(house.spots);
    this.x = this.spot.x; this.z = this.spot.z;
    this.yaw = Math.atan2(house.fx, house.fz) + rng.range(-1.2, 1.2);
    this.auraMat = new THREE.MeshBasicMaterial({
      color: isTarget ? 0xff2a2a : 0xff9a2a, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.aura = new THREE.Mesh(auraGeo, this.auraMat);
    this.aura.renderOrder = 999;
    this.aura.visible = false;
    this.aura.frustumCulled = false;
    this.hoser = !isTarget && rng.chance(0.3);
    if (this.hoser) {
      this.stream = new HoseStream();
      this.hoseMesh = part(boxGeo, mat(0x2e8b3a, 0.6), 0.07, 0.5, 0.07, 0, -0.8, 0);
      this.hoseMesh.visible = false;
      this.human.armR.add(this.hoseMesh);
    }
    this.place();
  }

  private place() {
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.yaw;
  }

  get outside(): boolean { return this.state !== "inside"; }

  private moveTo(tx: number, tz: number, speed: number, dt: number, ctx: PersonCtx): number {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    const step = Math.min(d, speed * dt);
    const px = this.x, pz = this.z;
    this.x += (dx / d) * step; this.z += (dz / d) * step;
    const p = { x: this.x, z: this.z };
    ctx.town.collide(p, 0.35, 0);
    this.x = p.x; this.z = p.z;
    const moved = Math.hypot(this.x - px, this.z - pz);
    if (moved < step * 0.35) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 0.6) { // slide around obstacles
      const sx = -dz / d, sz = dx / d;
      this.x += sx * speed * dt * 1.2; this.z += sz * speed * dt * 1.2;
    }
    const want = Math.atan2(dx, dz);
    this.yaw += angleDiff(this.yaw, want) * Math.min(1, dt * 10);
    return d - step;
  }

  private animate(speed: number, t: number, panic: boolean) {
    const h = this.human;
    if (speed > 0.05) {
      this.phase += speed * 0.075 * 60 * 0.016;
      const a = Math.sin(this.phase * 2.2) * (panic ? 0.9 : 0.5);
      h.legL.rotation.x = a; h.legR.rotation.x = -a;
      h.armL.rotation.x = panic ? -2.4 + Math.sin(this.phase * 3) * 0.4 : -a * 0.8;
      h.armR.rotation.x = panic ? -2.4 - Math.sin(this.phase * 3) * 0.4 : a * 0.8;
      h.group.position.y = Math.abs(Math.sin(this.phase * 2.2)) * 0.05;
    } else {
      h.legL.rotation.x *= 0.8; h.legR.rotation.x *= 0.8;
      h.armL.rotation.x = Math.sin(t * 0.7 + this.phase) * 0.06;
      h.armR.rotation.x = Math.sin(t * 0.8 + this.phase) * 0.06;
      h.group.position.y = 0;
    }
  }

  update(ctx: PersonCtx) {
    const { dt, t } = ctx;
    const dxp = ctx.px - this.x, dzp = ctx.pz - this.z, dp = Math.hypot(dxp, dzp);
    switch (this.state) {
      case "idle":
      case "return": {
        let spd = 0;
        if (this.state === "return") {
          const left = this.moveTo(this.spot.x, this.spot.z, 1.9, dt, ctx);
          spd = 1.9;
          if (left < 0.4) { this.state = "idle"; this.pause = 2; }
        } else if (this.wander) {
          const left = this.moveTo(this.wander.x, this.wander.z, 1.1, dt, ctx);
          spd = 1.1;
          if (left < 0.2) { this.wander = null; this.pause = 2 + Math.random() * 5; }
        } else {
          this.pause -= dt;
          if (this.pause <= 0) {
            const a = Math.random() * 6.28, r = 0.8 + Math.random() * 2.2;
            this.wander = { x: this.spot.x + Math.cos(a) * r, z: this.spot.z + Math.sin(a) * r };
          }
        }
        this.animate(spd, t, false);
        // scare checks
        let scare = false;
        if (dp < T.fleeNear && ctx.canSeePlayer(this.x, this.z)) scare = true;
        if (!scare && ctx.flashOn && dp < T.flashFlee && dp > 0.5) {
          const dot = (dxp / dp) * -ctx.fdx + (dzp / dp) * -ctx.fdz; // from player to person vs flash dir
          if (dot > 0.966 && ctx.canSeePlayer(this.x, this.z)) scare = true;
        }
        if (scare) {
          this.wander = null;
          this.scared = 0;
          if (this.hoser) {
            this.state = "hose";
            this.hoseT = 7;
            this.lostAim = 0;
            if (this.hoseMesh) this.hoseMesh.visible = true;
            ctx.speak(this, "hose");
          } else {
            const cover = this.isTarget && Math.random() < 0.75 ? ctx.cover(this, ctx.px, ctx.pz) : null;
            if (cover) { this.startHide(cover); ctx.onScare(this); }
            else { this.state = "flee"; ctx.onScare(this); }
          }
        } else {
          this.speakCd -= dt;
          if (this.speakCd <= 0) {
            if (dp > 6 && dp < 15 && ctx.canSeePlayer(this.x, this.z)) { ctx.speak(this, "idle"); this.speakCd = 16 + Math.random() * 14; }
            else this.speakCd = 3;
          }
        }
        break;
      }
      case "hose": {
        const yawTo = Math.atan2(dxp, dzp);
        this.yaw += angleDiff(this.yaw, yawTo) * Math.min(1, dt * 2.6);
        const h = this.human;
        h.armR.rotation.x = -1.45 + Math.sin(t * 9) * 0.05;
        h.armL.rotation.x = -1.1;
        h.legL.rotation.x *= 0.8; h.legR.rotation.x *= 0.8;
        h.group.position.y = 0;
        this.hoseT -= dt;
        const sees = ctx.canSeePlayer(this.x, this.z);
        this.lostAim = sees ? 0 : this.lostAim + dt;
        if (this.hoseT <= 0 || dp > 18 || this.lostAim > 1.6) {
          // the hose runs dry
          this.hoser = false;
          this.state = "return";
          if (this.hoseMesh) this.hoseMesh.visible = false;
          h.armR.rotation.x = 0; h.armL.rotation.x = 0;
        } else {
          ctx.onHose(this);
          if (sees && dp < 8.8 && Math.abs(angleDiff(this.yaw, yawTo)) < 0.14) ctx.onSoak(this);
        }
        break;
      }
      case "hide": {
        const spot = this.hideSpot!;
        this.scared += dt;
        const sy = this.group.scale.y;
        if (!this.crouched) {
          const left = this.moveTo(spot.x, spot.z, T.personRun, dt, ctx);
          this.animate(T.personRun, t, true);
          if (left < 0.5 || this.scared > 6) { this.crouched = true; this.hideT = 11 + Math.random() * 8; }
        } else {
          this.hideT -= dt;
          this.animate(0, t, false);
          this.group.scale.y += (0.62 - sy) * Math.min(1, dt * 8);
          if (this.bolts && dp < 1.7 && ctx.canSeePlayer(this.x, this.z)) {
            // found! make a run for the door
            this.endHide(); this.state = "flee"; this.scared = 0; ctx.onScare(this);
          } else if (this.hideT <= 0) { this.endHide(); this.state = "return"; }
        }
        break;
      }
      case "flee": {
        const door = this.house.door;
        const left = this.moveTo(door.x, door.z, T.personRun, dt, ctx);
        this.animate(T.personRun, t, true);
        this.scared += dt;
        if (left < 1.0 || this.scared > 9) {
          this.state = "inside";
          this.timer = T.insideTime;
          this.group.visible = false;
          ctx.onInside(this);
        }
        break;
      }
      case "inside": {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.x = this.house.door.x; this.z = this.house.door.z;
          this.state = "return";
          this.group.visible = true;
        }
        break;
      }
      case "grabbed":
        break;
    }
    if (this.stream) {
      const emitting = this.state === "hose";
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      this.stream.update(dt, emitting, this.x + fx * 1.15 + rx * 0.29, 1.3, this.z + fz * 1.15 + rz * 0.29, this.yaw);
    }
    if (this.state !== "grabbed") this.place();
  }

  /** hovering in the tractor bubble, flailing */
  updateGrabbed(t: number, x: number, y: number, z: number, yaw: number) {
    const h = this.human;
    this.group.position.set(x, y, z);
    this.group.scale.setScalar(0.6);
    this.group.rotation.set(Math.sin(t * 2.3) * 0.5, yaw + t * 0.8, Math.sin(t * 3.1) * 0.5);
    h.armL.rotation.x = -2.6 + Math.sin(t * 17) * 0.8; h.armR.rotation.x = -2.6 + Math.sin(t * 15 + 1) * 0.8;
    h.armL.rotation.z = 0.5; h.armR.rotation.z = -0.5;
    h.legL.rotation.x = Math.sin(t * 14) * 0.9; h.legR.rotation.x = Math.sin(t * 13 + 2) * 0.9;
    h.group.position.y = -0.85;
  }

  private startHide(spot: { x: number; z: number }) {
    this.state = "hide"; this.hideSpot = spot; this.crouched = false; this.scared = 0;
    this.bolts = Math.random() < 0.4;
  }
  private endHide() { this.crouched = false; this.group.scale.set(1, 1, 1); this.hideSpot = null; }

  /** online: a squad-mate scared the target, so they react here too */
  forceScare(kind: "hide" | "flee", x?: number, z?: number) {
    if (this.state !== "idle" && this.state !== "return") return;
    this.wander = null; this.scared = 0;
    if (kind === "hide" && x !== undefined && z !== undefined) this.startHide({ x, z });
    else this.state = "flee";
  }

  /** a teammate dropped them: back on their feet, heading home */
  release(x: number, z: number) {
    const h = this.human;
    this.group.scale.setScalar(1);
    this.crouched = false;
    this.group.rotation.set(0, this.yaw, 0);
    this.group.visible = true;
    h.group.position.y = 0;
    h.armL.rotation.set(0, 0, 0); h.armR.rotation.set(0, 0, 0);
    h.legL.rotation.set(0, 0, 0); h.legR.rotation.set(0, 0, 0);
    this.x = x; this.z = z;
    this.state = "return";
    this.place();
  }

  /** world spot where the Bio-sight glow is drawn */
  auraPos(): { x: number; z: number } {
    return this.state === "inside" ? this.house.interior : { x: this.x, z: this.z };
  }
}

// ------------------------------------------------------------------ garden hose
export class HoseStream {
  points: THREE.Points;
  private n = 44;
  private pos = new Float32Array(44 * 3);
  private vel = new Float32Array(44 * 3);
  private age = new Float32Array(44).fill(9);
  private head = 0;
  private acc = 0;
  private alive = 0;
  constructor() {
    for (let i = 0; i < this.n; i++) this.pos[i * 3 + 1] = -100;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.6, "rgba(210,235,255,0.8)"); gr.addColorStop(1, "rgba(200,230,255,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0xcdeaff, size: 0.2, transparent: true, opacity: 0.9, depthWrite: false }));
    this.points.frustumCulled = false;
  }
  update(dt: number, emit: boolean, ox: number, oy: number, oz: number, yaw: number) {
    if (!emit && this.alive === 0) return;
    if (emit) {
      this.acc += dt * 60;
      while (this.acc >= 1) {
        this.acc -= 1;
        const i = this.head; this.head = (this.head + 1) % this.n;
        const a = yaw + (Math.random() - 0.5) * 0.06;
        const sp = 12.5 + Math.random();
        this.pos[i * 3] = ox; this.pos[i * 3 + 1] = oy; this.pos[i * 3 + 2] = oz;
        this.vel[i * 3] = Math.sin(a) * sp; this.vel[i * 3 + 1] = 2.4 + Math.random() * 0.6; this.vel[i * 3 + 2] = Math.cos(a) * sp;
        this.age[i] = 0;
      }
    }
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] >= 1.6) { this.pos[i * 3 + 1] = -100; continue; }
      this.vel[i * 3 + 1] -= 9.8 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.age[i] += dt;
      if (this.pos[i * 3 + 1] < 0.05) { this.age[i] = 9; this.pos[i * 3 + 1] = -100; continue; }
      alive++;
    }
    this.alive = alive;
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ people at windows
export class WindowWaver {
  group = new THREE.Group();
  x: number; z: number;
  private arm: THREE.Group;
  private glow: THREE.Sprite;
  private phase = Math.random() * 6;
  private speakCd = 3 + Math.random() * 8;
  constructor(public house: HouseInfo, win: { x: number; z: number; y: number }, glowTex: THREE.Texture, public permanent: boolean) {
    this.x = win.x; this.z = win.z;
    const dark = new THREE.MeshBasicMaterial({ color: 0x0c0704 });
    this.group.position.set(win.x + house.fx * 0.12, 0, win.z + house.fz * 0.12);
    this.group.rotation.y = Math.atan2(house.fx, house.fz);
    const add = (geo: THREE.BufferGeometry, sx: number, sy: number, sz: number, x: number, y: number, z: number, parent: THREE.Object3D = this.group) => {
      const m = new THREE.Mesh(geo, dark); m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m;
    };
    add(boxGeo, 0.46, 0.5, 0.05, 0, 1.28, 0.02);
    add(sphGeo, 0.12, 0.14, 0.05, 0, 1.7, 0.02);
    add(boxGeo, 0.08, 0.38, 0.05, -0.27, 1.25, 0.02);
    this.arm = new THREE.Group();
    this.arm.position.set(0.27, 1.48, 0.03);
    add(boxGeo, 0.08, 0.4, 0.05, 0, -0.2, 0, this.arm);
    this.group.add(this.arm);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb860, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow.scale.set(2.4, 2.4, 1);
    this.glow.position.set(0, 1.5, -0.03);
    this.group.add(this.glow);
    this.group.visible = false;
  }
  /** returns true when it wants to shout something */
  update(t: number, dt: number, show: boolean, fist: boolean, near: boolean): boolean {
    this.group.visible = show;
    if (!show) return false;
    this.phase += dt;
    if (fist) this.arm.rotation.z = 2.7 + Math.sin(t * 15 + this.phase) * 0.35;
    else if (near) this.arm.rotation.z = 2.5 + Math.sin(t * 7 + this.phase) * 0.45;
    else this.arm.rotation.z += (0.1 - this.arm.rotation.z) * Math.min(1, dt * 4);
    this.glow.material.opacity = 0.7 + 0.12 * Math.sin(t * 2 + this.phase);
    this.speakCd -= dt;
    if (near && this.speakCd <= 0) { this.speakCd = 9 + Math.random() * 8; return true; }
    if (!near && this.speakCd <= 0) this.speakCd = 2;
    return false;
  }
}

// ------------------------------------------------------------------ hunters
export interface Crumb { x: number; z: number; t: number; id: number }
export interface HunterCtx {
  dt: number; t: number;
  px: number; pz: number;
  playerHidden: boolean;
  town: Town;
  canSee: (fx: number, fz: number) => boolean; // can a watcher at (fx,fz) see the player
  crumbs: Crumb[];
  alert: { x: number; z: number; id: number } | null;
}

type HState = "track" | "chase" | "rush" | "search";
export type HunterKind = "tracker" | "sprinter" | "creeper" | "climber";

const KIND_LOOK: Record<HunterKind, { skin: number; emi: number; dark: number; aura: number; sx: number; sy: number; rough: number }> = {
  tracker: { skin: 0x2c3236, emi: 0x070d12, dark: 0x12161a, aura: 0xb04bff, sx: 1, sy: 1, rough: 0.65 },
  sprinter: { skin: 0x3b2a2d, emi: 0x1f0709, dark: 0x1a0d0f, aura: 0xff4fa8, sx: 0.92, sy: 1.0, rough: 0.55 },
  creeper: { skin: 0x0b0e10, emi: 0x000000, dark: 0x050607, aura: 0x4fe8ff, sx: 1.05, sy: 1.04, rough: 0.9 },
  climber: { skin: 0x2e3a2b, emi: 0x0a1307, dark: 0x111a0f, aura: 0xc8ff3a, sx: 1.14, sy: 0.98, rough: 0.75 },
};

export class Hunter {
  group = new THREE.Group();
  aura: THREE.Mesh;
  x: number; z: number; yaw = 0;
  state: HState = "track";
  nextId: number;
  private lostT = 0;
  private searchT = 0;
  private searchCenter = { x: 0, z: 0 };
  private wander = { x: 0, z: 0 };
  private rushTo = { x: 0, z: 0 };
  private seenAlert = -1;
  private stuck = 0;
  private sideT = 0;
  private sideDir = 1;
  private phase = Math.random() * 6;
  private legL: THREE.Group; private legR: THREE.Group; private armL: THREE.Group; private armR: THREE.Group;
  private head: THREE.Mesh;
  speed = 0;
  y = 0;
  idx = -1;
  events: string[] = [];
  private burstT = 0;
  private burstCd = 3 + Math.random() * 2;
  private teleT = 0;
  private lungeT = 0;
  private lungeCd = 3;
  private climbing = false;

  constructor(x: number, z: number, nextId: number, public kind: HunterKind = "tracker") {
    this.x = x; this.z = z; this.nextId = nextId;
    this.searchCenter = { x, z };
    const look = KIND_LOOK[kind];
    this.group.rotation.order = "YXZ";
    this.group.scale.set(look.sx, look.sy, look.sx);
    const skin = new THREE.MeshStandardMaterial({ color: look.skin, roughness: look.rough, emissive: look.emi, metalness: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ color: look.dark, roughness: 0.8, emissive: 0x020304 });
    const g = this.group;
    const mkLeg = (x: number) => {
      const p = new THREE.Group(); p.position.set(x, 1.5, 0);
      p.add(part(boxGeo, skin, 0.13, 1.5, 0.15, 0, -0.75, 0));
      p.add(part(boxGeo, dark, 0.15, 0.1, 0.34, 0, -1.48, 0.08));
      g.add(p); return p;
    };
    const mkArm = (x: number) => {
      const p = new THREE.Group(); p.position.set(x, 2.55, 0);
      p.add(part(boxGeo, skin, 0.08, 1.6, 0.09, 0, -0.8, 0));
      p.add(part(boxGeo, dark, 0.05, 0.4, 0.05, 0, -1.78, 0.02));
      g.add(p); return p;
    };
    this.legL = mkLeg(-0.13); this.legR = mkLeg(0.13);
    this.armL = mkArm(-0.3); this.armR = mkArm(0.3);
    g.add(part(boxGeo, skin, 0.38, 1.0, 0.22, 0, 2.05, 0));
    g.add(part(boxGeo, skin, 0.3, 0.3, 0.2, 0, 1.45, 0));
    g.add(part(boxGeo, skin, 0.09, 0.3, 0.09, 0, 2.65, 0));
    this.head = part(sphGeo, skin, 0.17, 0.34, 0.19, 0, 3.0, 0.02);
    g.add(this.head);
    g.add(part(boxGeo, dark, 0.11, 0.012, 0.02, 0, 2.82, 0.19)); // a thin seam where a mouth would be
    this.aura = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 2.6, 4, 8), new THREE.MeshBasicMaterial({
      color: look.aura, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.aura.position.y = 1.7;
    this.aura.renderOrder = 999;
    this.aura.visible = false;
    this.aura.frustumCulled = false;
    this.place();
  }

  private place() {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;
    this.group.rotation.x = this.kind === "creeper" ? 0.2 : 0;
  }

  private adjust(sp: number): number {
    if (this.kind === "sprinter") return this.teleT > 0 ? 0 : this.burstT > 0 ? 9.2 : sp * 0.88;
    if (this.kind === "creeper") return this.lungeT > 0 ? 9.2 : sp * 0.78;
    return sp;
  }

  private step(tx: number, tz: number, speed: number, ctx: HunterCtx): number {
    const dt = ctx.dt;
    speed = this.adjust(speed);
    let dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    dx /= d; dz /= d;
    if (this.sideT > 0) { this.sideT -= dt; const sx = -dz * this.sideDir, sz = dx * this.sideDir; dx = (dx + sx) * 0.7; dz = (dz + sz) * 0.7; }
    const st = Math.min(d, speed * dt);
    const px = this.x, pz = this.z;
    this.x += dx * st; this.z += dz * st;
    const p = { x: this.x, z: this.z };
    if (this.kind === "climber") {
      const q = { x: p.x, z: p.z };
      ctx.town.collide(q, 0.5, 0);
      ctx.town.collide(p, 0.5, 2.05); // fences and cars are no obstacle for a climber
      this.climbing = Math.hypot(q.x - p.x, q.z - p.z) > 0.02;
    } else ctx.town.collide(p, 0.5, 0);
    this.x = p.x; this.z = p.z;
    const moved = Math.hypot(this.x - px, this.z - pz);
    this.stuck = moved < st * 0.4 ? this.stuck + dt : 0;
    if (this.stuck > 0.5) { this.sideT = 0.8; this.sideDir = Math.random() < 0.5 ? 1 : -1; this.stuck = 0; }
    this.yaw += angleDiff(this.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6);
    this.speed = speed;
    return d - st;
  }

  startRush(x: number, z: number) { this.state = "rush"; this.rushTo = { x, z }; }

  private nearestCrumbId(crumbs: Crumb[]): number {
    let best = -1, bd = 1e9;
    for (const c of crumbs) { const d = Math.hypot(c.x - this.x, c.z - this.z); if (d < bd) { bd = d; best = c.id; } }
    return bd < 9 ? best : -1;
  }

  /** returns true when it has caught the player */
  update(ctx: HunterCtx): boolean {
    const { dt, t } = ctx;
    const dp = Math.hypot(ctx.px - this.x, ctx.pz - this.z);
    this.speed = 0;
    const sees = dp < 24 && ctx.canSee(this.x, this.z);
    if (ctx.alert && ctx.alert.id !== this.seenAlert) {
      this.seenAlert = ctx.alert.id;
      this.state = "rush"; this.rushTo = { x: ctx.alert.x, z: ctx.alert.z };
    }
    if (sees && this.state !== "chase") { this.state = "chase"; this.lostT = 0; }

    // special behaviours
    if (this.kind === "sprinter") {
      if (this.teleT > 0) { this.teleT -= dt; if (this.teleT <= 0) this.burstT = 1.15; }
      else if (this.burstT > 0) this.burstT -= dt;
      else {
        this.burstCd -= dt;
        if (this.burstCd <= 0 && (sees || (this.state === "track" && dp < 70))) { this.teleT = 0.6; this.burstCd = 4.5 + Math.random() * 2.5; this.events.push("shriek"); }
      }
    } else if (this.kind === "creeper") {
      this.lungeCd -= dt;
      if (this.lungeT > 0) this.lungeT -= dt;
      else if (sees && dp < 8 && this.lungeCd <= 0) { this.lungeT = 0.9; this.lungeCd = 6; this.events.push("lunge"); }
    }
    const wasClimbing = this.y > 0.5;

    switch (this.state) {
      case "track": {
        const cr = ctx.crumbs;
        if (!cr.length) { this.state = "search"; this.searchT = 0; this.searchCenter = { x: this.x, z: this.z }; break; }
        if (this.nextId < cr[0].id) this.nextId = cr[0].id;
        const last = cr[cr.length - 1];
        if (this.nextId > last.id) { // at the head of the trail
          this.state = "search"; this.searchT = 0; this.searchCenter = { x: last.x, z: last.z }; break;
        }
        const c = cr[this.nextId - cr[0].id];
        const lag = (last.id - this.nextId) * T.crumbSpacing;
        const sp = lag > 40 ? T.hunterChase * 0.95 : T.hunterTrack;
        const left = this.step(c.x, c.z, sp, ctx);
        if (left < 1.3) this.nextId++;
        break;
      }
      case "chase": {
        if (sees) {
          this.lostT = 0;
          this.step(ctx.px, ctx.pz, T.hunterChase, ctx);
        } else {
          this.lostT += dt;
          this.step(ctx.px, ctx.pz, T.hunterChase * 0.8, ctx);
          if (this.lostT > 2.2) {
            const id = this.nearestCrumbId(ctx.crumbs);
            if (id >= 0) { this.state = "track"; this.nextId = id; }
            else { this.state = "search"; this.searchT = 0; this.searchCenter = { x: this.x, z: this.z }; }
          }
        }
        break;
      }
      case "rush": {
        const left = this.step(this.rushTo.x, this.rushTo.z, T.hunterChase * 0.92, ctx);
        if (left < 2) { this.state = "search"; this.searchT = 0; this.searchCenter = { x: this.rushTo.x, z: this.rushTo.z }; }
        break;
      }
      case "search": {
        this.searchT += dt;
        // pick up a fresh trail if one is close by
        const id = this.nearestCrumbId(ctx.crumbs);
        if (id >= 0 && ctx.crumbs.length) { this.state = "track"; this.nextId = id; break; }
        // the scent slowly pulls them towards you
        if (this.searchT > 9) {
          const dx = ctx.px - this.searchCenter.x, dz = ctx.pz - this.searchCenter.z, d = Math.hypot(dx, dz) || 1;
          this.searchCenter.x += (dx / d) * 1.3 * dt; this.searchCenter.z += (dz / d) * 1.3 * dt;
        }
        const dw = Math.hypot(this.wander.x - this.x, this.wander.z - this.z);
        if (dw < 1.2 || this.searchT < 0.05) {
          const a = Math.random() * 6.28, r = 2 + Math.random() * 7;
          this.wander = { x: this.searchCenter.x + Math.cos(a) * r, z: this.searchCenter.z + Math.sin(a) * r };
        }
        this.step(this.wander.x, this.wander.z, 3.0, ctx);
        break;
      }
    }
    this.animLimbs(dt, t);
    // hopping over a fence
    const ty = this.climbing ? 2.1 : 0;
    this.y += (ty - this.y) * Math.min(1, dt * 9);
    if (this.y > 0.5 && !wasClimbing) this.events.push("climb");
    this.hopPose();
    this.place();
    return dp < T.hunterCatch && (!ctx.playerHidden || dp < 1.3);
  }

  get isSearching(): boolean { return this.state === "search"; }
  get isTelegraphing(): boolean { return this.teleT > 0; }

  /** online: a squad-mate's hunter, drawn where their game says it is */
  puppet(dt: number, t: number, x: number, z: number, yaw: number, y: number, speed: number, search: boolean, tele: boolean) {
    const k = Math.min(1, dt * 12);
    if (Math.hypot(x - this.x, z - this.z) > 10) { this.x = x; this.z = z; }
    else { this.x += (x - this.x) * k; this.z += (z - this.z) * k; }
    this.yaw += angleDiff(this.yaw, yaw) * k;
    this.y += (y - this.y) * k;
    this.speed = speed;
    this.state = search ? "search" : "track";
    this.teleT = tele ? 0.6 : 0;
    this.animLimbs(dt, t);
    this.hopPose();
    this.place();
  }

  private animLimbs(dt: number, t: number) {
    const sp = this.speed;
    if (sp > 0.1) {
      this.phase += dt * sp * 1.15;
      const a = Math.sin(this.phase) * 0.55;
      this.legL.rotation.x = a; this.legR.rotation.x = -a;
      this.armL.rotation.x = -a * 0.5 - 0.1; this.armR.rotation.x = a * 0.5 - 0.1;
      this.head.rotation.z = Math.sin(this.phase * 0.5) * 0.18;
    } else {
      this.legL.rotation.x *= 0.85; this.legR.rotation.x *= 0.85;
      this.head.rotation.z = Math.sin(t * 1.3) * 0.2;
      this.head.rotation.y = Math.sin(t * 0.9) * 0.5;
    }
    if (this.state === "search") this.head.rotation.y = Math.sin(t * 2.2) * 0.9;
    if (this.teleT > 0) { this.head.rotation.x = -0.7; this.armL.rotation.x = -1.3; this.armR.rotation.x = -1.3; } else this.head.rotation.x = 0;
  }

  private hopPose() {
    if (this.y > 0.3) { this.armL.rotation.x = -2.5; this.armR.rotation.x = -2.5; this.legL.rotation.x = -0.6; this.legR.rotation.x = 0.4; }
  }
}

// ------------------------------------------------------------------ police
export class CopCar {
  group = new THREE.Group();
  x: number; z: number; heading: number;
  private ni: number; private nj: number; private pi: number; private pj: number;
  private sweepPhase = Math.random() * 6;
  spot: THREE.SpotLight;
  cone: THREE.Mesh;
  private bar: THREE.Mesh[] = [];
  private glows: THREE.Sprite[] = [];
  detect = 0;
  blocked = false;
  active = false;
  lockT = 0;
  cooldown = 0;
  private speed = 8.5;
  private spotYaw = 0;
  private town: Town;

  constructor(town: Town, startI: number, startJ: number, glowTex: THREE.Texture) {
    this.town = town;
    this.pi = startI; this.pj = startJ;
    const nb = this.neighbors(startI, startJ);
    [this.ni, this.nj] = nb[Math.floor(Math.random() * nb.length)];
    this.x = town.xr[startI]; this.z = town.zr[startJ];
    this.heading = Math.atan2(town.xr[this.ni] - this.x, town.zr[this.nj] - this.z);
    this.spotYaw = this.heading;
    const body = new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.4, metalness: 0.5 });
    const white = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x06090c, roughness: 0.1, metalness: 0.7 });
    const g = this.group;
    g.add(part(boxGeo, body, 1.9, 0.75, 4.8, 0, 0.7, 0));
    g.add(part(boxGeo, white, 1.92, 0.4, 2.0, 0, 0.62, 0.0));
    g.add(part(boxGeo, body, 1.7, 0.5, 2.5, 0, 1.28, -0.3));
    g.add(part(boxGeo, glass, 1.72, 0.36, 2.2, 0, 1.3, -0.3));
    for (const wx of [-0.95, 0.95]) for (const wz of [-1.5, 1.5]) g.add(part(boxGeo, mat(0x0a0a0a), 0.25, 0.7, 0.7, wx, 0.35, wz));
    const mkBar = (x: number, c: number) => {
      const m = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: c }));
      m.scale.set(0.45, 0.14, 0.28); m.position.set(x, 1.62, -0.3); g.add(m); this.bar.push(m);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.9 }));
      s.scale.set(3.6, 3.6, 1); s.position.set(x, 1.7, -0.3); g.add(s); this.glows.push(s);
    };
    mkBar(-0.3, 0xff2020); mkBar(0.3, 0x2a5aff);
    for (const hx of [-0.65, 0.65]) {
      const h = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0xfff2c8 }));
      h.scale.set(0.3, 0.16, 0.05); h.position.set(hx, 0.75, 2.4); g.add(h);
    }
    // spotlight
    this.spot = new THREE.SpotLight(0xdfeaff, 1400, 46, 0.2, 0.45, 1.3);
    this.spot.position.set(0, 1.7, 0);
    this.group.add(this.spot);
    this.group.add(this.spot.target);
    // visible beam cone
    const len = 30, rad = Math.tan(0.2) * len;
    const cg = new THREE.ConeGeometry(rad, len, 20, 1, true);
    cg.translate(0, -len / 2, 0); cg.rotateX(-Math.PI / 2);
    this.cone = new THREE.Mesh(cg, beamConeMaterial(0xcfe0ff, 0.085, len));
    this.cone.frustumCulled = false;
    this.group.add(this.cone);
    this.place();
  }

  deactivate() {
    this.active = false;
    this.group.position.set(0, -80, 0);
    this.spot.intensity = 0;
    this.cone.visible = false;
    this.glows.forEach((g) => (g.visible = false));
  }

  activate(i: number, j: number) {
    this.active = true;
    this.pi = i; this.pj = j;
    const nb = this.neighbors(i, j);
    [this.ni, this.nj] = nb[Math.floor(Math.random() * nb.length)];
    this.x = this.town.xr[i]; this.z = this.town.zr[j];
    this.heading = Math.atan2(this.town.xr[this.ni] - this.x, this.town.zr[this.nj] - this.z);
    this.spotYaw = this.heading;
    this.detect = 0; this.lockT = 0; this.cooldown = 4;
    this.spot.intensity = 1400;
    this.cone.visible = true;
    this.place();
  }

  private neighbors(i: number, j: number): [number, number][] {
    const n: [number, number][] = [];
    if (i > 0) n.push([i - 1, j]);
    if (i < 3) n.push([i + 1, j]);
    if (j > 0) n.push([i, j - 1]);
    if (j < 2) n.push([i, j + 1]);
    return n;
  }

  private place() {
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.heading;
  }

  /** circles used to keep the player out of the car */
  pushOut(p: { x: number; z: number }, r: number) {
    const hx = Math.sin(this.heading), hz = Math.cos(this.heading);
    for (const o of [-1.6, 0, 1.6]) {
      const cx = this.x + hx * o, cz = this.z + hz * o;
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz), mr = r + 1.0;
      if (d < mr) { const s = d > 1e-5 ? 1 : 0; p.x += s ? (dx / d) * (mr - d) : mr; p.z += s ? (dz / d) * (mr - d) : 0; }
    }
  }

  /** returns true the moment the spotlight has locked onto the player */
  update(dt: number, t: number, px: number, pz: number, hidden: boolean, canSee: (fx: number, fz: number) => boolean): boolean {
    if (!this.active) return false;
    const town = this.town;
    // driving
    const tx = town.xr[this.ni], tz = town.zr[this.nj];
    const dirx = tx - town.xr[this.pi], dirz = tz - town.zr[this.pj];
    const dl = Math.hypot(dirx, dirz) || 1;
    const lane = 2.2;
    const wx = tx + (-dirz / dl) * lane, wz = tz + (dirx / dl) * lane;
    const want = Math.atan2(wx - this.x, wz - this.z);
    this.heading += angleDiff(this.heading, want) * Math.min(1, dt * 2.6);
    const slow = this.lockT > 0 ? 0.25 : 1;
    this.x += Math.sin(this.heading) * this.speed * slow * dt;
    this.z += Math.cos(this.heading) * this.speed * slow * dt;
    if (Math.hypot(tx - this.x, tz - this.z) < 7) {
      const nb = this.neighbors(this.ni, this.nj).filter(([a, b]) => !(a === this.pi && b === this.pj));
      const cur: [number, number] = [this.ni, this.nj];
      const pick = nb.length ? nb[Math.floor(Math.random() * nb.length)] : [this.pi, this.pj] as [number, number];
      this.pi = cur[0]; this.pj = cur[1];
      this.ni = pick[0]; this.nj = pick[1];
    }
    this.place();

    // siren flash
    const ph = Math.floor(t * 5) % 2;
    (this.bar[0].material as THREE.MeshBasicMaterial).color.setHex(ph ? 0xff2020 : 0x300808);
    (this.bar[1].material as THREE.MeshBasicMaterial).color.setHex(ph ? 0x08102e : 0x2a5aff);
    this.glows[0].visible = !!ph; this.glows[1].visible = !ph;

    // spotlight sweep
    let aimYaw: number;
    if (this.lockT > 0) {
      this.lockT -= dt;
      aimYaw = Math.atan2(px - this.x, pz - this.z);
    } else {
      this.sweepPhase += dt * 0.55;
      aimYaw = this.heading + Math.sin(this.sweepPhase) * 1.35 + (Math.sin(this.sweepPhase * 2.1) > 0.7 ? 0.2 : 0);
    }
    this.spotYaw += angleDiff(this.spotYaw, aimYaw) * Math.min(1, dt * 5);
    const rel = this.spotYaw - this.heading;
    const aimX = Math.sin(rel), aimZ = Math.cos(rel);
    this.spot.target.position.set(aimX * 22, -1.0, aimZ * 22);
    this.cone.rotation.set(0, 0, 0);
    this.cone.position.set(0, 1.7, 0);
    // cone points along -z by construction? it was built along -y -> z. orient with yaw `rel`, pitch down a little
    this.cone.rotation.order = "YXZ";
    this.cone.rotation.y = rel;
    this.cone.rotation.x = 0.07;

    // detection
    this.cooldown -= dt;
    const dx = px - this.x, dz = pz - this.z, d = Math.hypot(dx, dz);
    let inBeam = false;
    this.blocked = false;
    if (d < 32) {
      const ang = Math.abs(angleDiff(this.spotYaw, Math.atan2(dx, dz)));
      if (ang < 0.24) {
        if (!hidden && canSee(this.x, this.z)) inBeam = ang < 0.2; else this.blocked = true;
      }
    }
    let locked = false;
    if (inBeam && this.cooldown <= 0) {
      this.detect += dt;
      if (this.detect > 1.0) { this.detect = 0; this.cooldown = 10; this.lockT = 2.2; locked = true; }
    } else this.detect = Math.max(0, this.detect - dt * 0.8);
    return locked;
  }

  get beaming(): boolean { return this.detect > 0.05; }
}

// ------------------------------------------------------------------ beam shader helpers
export function beamConeMaterial(color: number, strength: number, length: number, inside = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength }, uLen: { value: length }, uInside: { value: inside ? 1 : 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vT; uniform float uLen;
      void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = -mv.xyz; vT = clamp(abs(position.z)/uLen, 0., 1.); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uStrength; uniform float uInside; varying vec3 vN; varying vec3 vV; varying float vT;
      void main(){
        float f = abs(dot(normalize(vN), normalize(vV)));
        float fe = mix(f, 1.0 - f, uInside);
        float a = uStrength * (0.3 + 0.7 * pow(fe, 1.2)) * smoothstep(0.0, 0.12, vT) * (1.0 - vT*0.7);
        gl_FragColor = vec4(uColor*a, a);
      }`,
  });
}

// ------------------------------------------------------------------ loot
export function buildLootMesh(def: LootDef): THREE.Group {
  const g = new THREE.Group();
  const m = (c: number, r = 0.6, met = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: met });
  switch (def.id) {
    case "microwave":
      g.add(part(boxGeo, m(0xcfd2d4), 0.55, 0.32, 0.42, 0, 0.16, 0));
      g.add(part(boxGeo, m(0x101820, 0.2), 0.34, 0.2, 0.02, -0.06, 0.17, 0.215));
      g.add(part(boxGeo, m(0x222222), 0.09, 0.2, 0.02, 0.2, 0.17, 0.215));
      break;
    case "radio":
      g.add(part(boxGeo, m(0x2a3a66), 0.2, 0.3, 0.1, 0, 0.15, 0));
      g.add(part(boxGeo, m(0x9aa0a8), 0.03, 0.22, 0.03, 0.07, 0.4, 0));
      g.add(part(boxGeo, m(0x66ffaa, 0.4), 0.1, 0.06, 0.02, -0.02, 0.22, 0.06));
      break;
    case "wire": {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 8, 16), m(0xc7702f, 0.35, 0.8));
      tor.rotation.x = Math.PI / 2; tor.position.y = 0.1; tor.castShadow = true; g.add(tor);
      const tor2 = tor.clone(); tor2.position.y = 0.2; g.add(tor2);
      break;
    }
    case "gnome":
      g.add(part(boxGeo, m(0x2a5aa8), 0.2, 0.26, 0.16, 0, 0.13, 0));
      g.add(part(sphGeo, m(0xf0e6dc), 0.11, 0.12, 0.1, 0, 0.3, 0.04));
      { const hat = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 8), m(0xd23a2a)); hat.position.y = 0.5; hat.castShadow = true; g.add(hat); }
      break;
    default:
      g.add(part(boxGeo, m(0x3a3f46, 0.5, 0.4), 0.3, 0.22, 0.2, 0, 0.11, 0));
      g.add(part(boxGeo, m(0xb8b0a0, 0.4, 0.8), 0.04, 0.05, 0.04, -0.08, 0.25, 0));
      g.add(part(boxGeo, m(0xb8b0a0, 0.4, 0.8), 0.04, 0.05, 0.04, 0.08, 0.25, 0));
  }
  return g;
}

export class LootItem {
  group = new THREE.Group();
  taken = false;
  private glow: THREE.Sprite;
  private body: THREE.Group;
  constructor(public def: LootDef, public x: number, public y: number, public z: number, glowTex: THREE.Texture) {
    this.body = buildLootMesh(def);
    this.group.add(this.body);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x66ffc0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.glow.scale.set(2.2, 2.2, 1);
    this.glow.position.y = 0.35;
    this.group.add(this.glow);
    this.group.position.set(x, y, z);
    this.body.rotation.y = Math.random() * 6;
  }
  update(t: number) {
    this.body.rotation.y += 0.01;
    this.glow.material.opacity = 0.35 + 0.25 * Math.sin(t * 2.4 + this.x);
  }
}

// ------------------------------------------------------------------ saucers & beams
const saucerGeo = (() => {
  const pts = [
    [0.01, -0.35], [1.8, -0.3], [3.4, -0.1], [5.6, 0.35], [6.3, 0.75], [5.6, 1.1], [3.4, 1.45], [1.8, 1.7], [0.01, 1.8],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 36);
})();

export class Saucer {
  group = new THREE.Group();
  private beam: THREE.Mesh;
  private glowBeam: THREE.Mesh;
  private ring: THREE.Mesh;
  private fill: THREE.Mesh;
  private pool: THREE.Mesh;
  private rim: THREE.Group = new THREE.Group();
  private lights: THREE.Mesh[] = [];
  private bm: THREE.ShaderMaterial; private gm: THREE.ShaderMaterial;
  private fillMat: THREE.MeshBasicMaterial; private ringMat: THREE.MeshBasicMaterial; private poolMat: THREE.MeshBasicMaterial;
  alt: number;
  targetAlt: number;
  intensity = 1;
  charge = 1;
  color = new THREE.Color(0x58ffa0);
  constructor(public x: number, public z: number, alt: number, public radius: number, glowTex: THREE.Texture, startAlt?: number) {
    this.targetAlt = alt; this.alt = startAlt ?? alt;
    const hull = new THREE.Mesh(saucerGeo, new THREE.MeshStandardMaterial({ color: 0x8d999c, roughness: 0.4, metalness: 0.6, emissive: 0x1a3a30 }));
    this.group.add(hull);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x66ffb0, emissive: 0x2cff8a, emissiveIntensity: 0.9, transparent: true, opacity: 0.8, roughness: 0.1 }));
    dome.position.y = 1.7;
    this.group.add(dome);
    const lm = new THREE.MeshBasicMaterial({ color: 0xd8ffe8 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 4), lm.clone());
      l.position.set(Math.cos(a) * 6.1, 0.75, Math.sin(a) * 6.1);
      this.rim.add(l); this.lights.push(l);
    }
    this.group.add(this.rim);
    const under = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), new THREE.MeshBasicMaterial({ color: 0x9fffc8, side: THREE.DoubleSide }));
    under.rotation.x = Math.PI / 2; under.position.y = -0.4; this.group.add(under);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x58ffa0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.scale.set(26, 26, 1); halo.position.y = -0.3; this.group.add(halo);

    const mk = (rt: number, rb: number, strength: number) => {
      const geo = new THREE.CylinderGeometry(rt, rb, 1, 28, 1, true);
      const m = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uColor: { value: this.color.clone() }, uI: { value: 1 }, uStrength: { value: strength } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
        fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uI; uniform float uStrength; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
          void main(){
            float f = abs(dot(normalize(vN), normalize(vV)));
            float h = vUv.y;
            float st = sin(vUv.x*60. + uTime*1.5 - h*14.)*0.5+0.5;
            float st2 = sin(vUv.x*23. - uTime*0.9 + h*6.)*0.5+0.5;
            float a = uStrength * uI * (0.55 + 0.45*st*st2) * (0.35 + 0.65*h) * (0.35 + 0.65*f);
            gl_FragColor = vec4(uColor*a, a);
          }`,
      });
      return { m, mesh: new THREE.Mesh(geo, m) };
    };
    const b = mk(1.8, radius, 1.25);
    const gl = mk(4.2, radius * 2.4, 0.3);
    this.bm = b.m; this.gm = gl.m; this.beam = b.mesh; this.glowBeam = gl.mesh;
    this.beam.frustumCulled = false; this.glowBeam.frustumCulled = false;
    this.fillMat = new THREE.MeshBasicMaterial({ color: 0xc8ff50, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x9dffc8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.poolMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x40ff90, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const rg = new THREE.RingGeometry(radius - 0.28, radius, 48); rg.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(rg, this.ringMat);
    const fg = new THREE.CircleGeometry(radius, 40); fg.rotateX(-Math.PI / 2);
    this.fill = new THREE.Mesh(fg, this.fillMat);
    const pg = new THREE.PlaneGeometry(radius * 5, radius * 5); pg.rotateX(-Math.PI / 2);
    this.pool = new THREE.Mesh(pg, this.poolMat);
    this.ring.position.set(x, 0.2, z); this.fill.position.set(x, 0.21, z); this.pool.position.set(x, 0.19, z);
    this.group.position.set(x, this.alt, z);
  }
  /** add ground bits and beams to a parent (they live in world space) */
  attach(parent: THREE.Object3D) {
    parent.add(this.group, this.beam, this.glowBeam, this.ring, this.fill, this.pool);
    this.beam.position.set(this.x, 0, this.z); this.glowBeam.position.set(this.x, 0, this.z);
  }
  detach(parent: THREE.Object3D) { parent.remove(this.group, this.beam, this.glowBeam, this.ring, this.fill, this.pool); }
  update(t: number, dt: number) {
    this.alt += (this.targetAlt - this.alt) * Math.min(1, dt * 1.2);
    this.group.position.set(this.x, this.alt + Math.sin(t * 0.8 + this.x) * 0.3, this.z);
    this.rim.rotation.y += dt * 0.6;
    this.lights.forEach((l, i) => ((l.material as THREE.MeshBasicMaterial).color.setHSL(0.4, 1, 0.55 + 0.35 * Math.sin(t * 4 + i))));
    const h = Math.max(1, this.alt - 0.3);
    for (const m of [this.beam, this.glowBeam]) { m.scale.set(1, h, 1); m.position.y = h / 2; }
    for (const m of [this.bm, this.gm]) { m.uniforms.uTime.value = t; m.uniforms.uI.value = this.intensity; m.uniforms.uColor.value.copy(this.color); }
    this.fill.scale.set(this.charge, 1, this.charge);
    this.fillMat.color.copy(this.color);
    this.ringMat.color.copy(this.color);
    this.poolMat.color.copy(this.color);
    this.fillMat.opacity = 0.2 + 0.2 * Math.sin(t * 6) * (this.charge < 1 ? 1 : 0.4);
    this.poolMat.opacity = 0.25 + 0.5 * this.intensity;
  }
}

// ------------------------------------------------------------------ tractor bubble
export function makeBubble(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = pow(f, 2.2)*0.9 + 0.07 + 0.05*sin(uTime*5.); gl_FragColor = vec4(vec3(0.25,1.0,0.55)*a, a); }`,
  }));
  m.renderOrder = 5;
  return m;
}


import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RNG, clamp } from "./util";
import { STREET_NAMES, TOWN_NAMES } from "./data";
import { Textures, signTexture } from "./textures";

export const FOG_COLOR = 0x0b1812;

export interface Solid {
  kind: 0 | 1; // 0 box, 1 circle
  x0: number; z0: number; x1: number; z1: number;
  cx: number; cz: number; r: number;
  h: number;
  solid: boolean;
  opaque: boolean;
  bush: boolean;
  stamp: number;
}

export interface HouseInfo {
  id: number;
  x: number; z: number; rot: number;
  fx: number; fz: number;
  w: number; d: number;
  door: { x: number; z: number };
  interior: { x: number; z: number };
  spots: { x: number; z: number }[];
  windows: { x: number; z: number; y: number }[];
  street: string;
  number: number;
}

export interface LootSpot { x: number; y: number; z: number }
export interface Lamp { x: number; y: number; z: number; flicker: boolean }

const UV_SCALE: Record<string, number> = { siding: 1.6, roof: 2.2, concrete: 4, asphalt: 6, wood: 1.8 };
const V3 = THREE.Vector3;

class Batch {
  geos = new Map<string, THREE.BufferGeometry[]>();
  frame = new THREE.Matrix4();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private one = new THREE.Vector3(1, 1, 1);

  private list(key: string): THREE.BufferGeometry[] {
    let l = this.geos.get(key);
    if (!l) { l = []; this.geos.set(key, l); }
    return l;
  }
  private uv(g: THREE.BufferGeometry, key: string) {
    const pos = g.attributes.position, nor = g.attributes.normal;
    const s = 1 / (UV_SCALE[key] ?? 1);
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
      let u: number, v: number;
      if (ax >= ay && ax >= az) { u = pos.getZ(i); v = pos.getY(i); }
      else if (ay >= az) { u = pos.getX(i); v = pos.getZ(i); }
      else { u = pos.getX(i); v = pos.getY(i); }
      uv[i * 2] = u * s; uv[i * 2 + 1] = v * s;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  }
  private paint(g: THREE.BufferGeometry, color: number) {
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  }
  box(key: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number, ry = 0, rx = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
    this.uv(g, key);
    this.e.set(rx, ry, 0, "YXZ");
    this.q.setFromEuler(this.e);
    this.m.compose(new V3(cx, cy, cz), this.q, this.one);
    this.m.premultiply(this.frame);
    g.applyMatrix4(this.m);
    this.paint(g, color);
    this.list(key).push(g);
  }
  cyl(key: string, x: number, y: number, z: number, rt: number, rb: number, h: number, color: number, seg = 8) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg).toNonIndexed();
    this.uv(g, key);
    this.m.makeTranslation(x, y + h / 2, z);
    this.m.premultiply(this.frame);
    g.applyMatrix4(this.m);
    this.paint(g, color);
    this.list(key).push(g);
  }
  tri(key: string, a: number[], b: number[], c: number[], color: number, out: number[]) {
    const va = new V3(a[0], a[1], a[2]), vb = new V3(b[0], b[1], b[2]), vc = new V3(c[0], c[1], c[2]);
    const n = new V3().subVectors(vb, va).cross(new V3().subVectors(vc, va));
    const flip = n.x * out[0] + n.y * out[1] + n.z * out[2] < 0;
    const p = flip ? [va, vc, vb] : [va, vb, vc];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p.flatMap((v) => [v.x, v.y, v.z])), 3));
    g.computeVertexNormals();
    this.uv(g, key);
    g.applyMatrix4(this.frame);
    this.paint(g, color);
    this.list(key).push(g);
  }
  toWorld(lx: number, lz: number): { x: number; z: number } {
    const v = new V3(lx, 0, lz).applyMatrix4(this.frame);
    return { x: v.x, z: v.z };
  }
}

export interface Dyn { update(t: number, dt: number, cam: THREE.Camera): void }

export class Town {
  seed: number;
  name: string;
  xr = [-145.5, -48.5, 48.5, 145.5];
  zr = [-77, 0, 77];
  streetsV: string[] = [];
  streetsH: string[] = [];
  group = new THREE.Group();
  houses: HouseInfo[] = [];
  lamps: Lamp[] = [];
  bushes: Solid[] = [];
  lootSpots: LootSpot[] = [];
  tvMats: THREE.MeshStandardMaterial[] = [];
  spawn = { x: 0, z: 0, yaw: 0 };
  saucerPos = new THREE.Vector3();
  bounds = { x: 222, z: 150 };
  private solids: Solid[] = [];
  private grid = new Map<number, Solid[]>();
  private stampN = 1;
  private lampLights: THREE.PointLight[] = [];
  private lampStreaks: THREE.Mesh[] = [];
  private lightTimer = 0;
  private lampActive: number[] = [];
  private rng: RNG;
  private haloMat: THREE.ShaderMaterial | null = null;

  constructor(seed: number, private tex: Textures) {
    this.seed = seed;
    this.rng = new RNG(seed);
    const r = this.rng;
    this.name = r.pick(TOWN_NAMES);
    const names = r.shuffle([...STREET_NAMES]);
    this.streetsV = names.slice(0, 4);
    this.streetsH = names.slice(4, 7);
    this.build();
  }

  // ---------- spatial helpers ----------
  private cell(v: number): number { return Math.floor(v / 8); }
  private key(ix: number, iz: number): number { return (ix + 512) * 1024 + (iz + 512); }
  private register(s: Solid) {
    this.solids.push(s);
    const ix0 = this.cell(s.x0), ix1 = this.cell(s.x1), iz0 = this.cell(s.z0), iz1 = this.cell(s.z1);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const k = this.key(ix, iz);
      let l = this.grid.get(k);
      if (!l) { l = []; this.grid.set(k, l); }
      l.push(s);
    }
  }
  addBox(x0: number, z0: number, x1: number, z1: number, h: number, opaque = true, solid = true) {
    this.register({ kind: 0, x0, z0, x1, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: 0, h, solid, opaque, bush: false, stamp: 0 });
  }
  addCircle(x: number, z: number, r: number, h: number, opaque = true, solid = true, bush = false): Solid {
    const s: Solid = { kind: 1, x0: x - r, z0: z - r, x1: x + r, z1: z + r, cx: x, cz: z, r, h, solid, opaque, bush, stamp: 0 };
    this.register(s);
    return s;
  }
  private addLocalBox(b: Batch, cx: number, cz: number, sx: number, sz: number, h: number, opaque = true) {
    const pts = [b.toWorld(cx - sx / 2, cz - sz / 2), b.toWorld(cx + sx / 2, cz + sz / 2)];
    this.addBox(Math.min(pts[0].x, pts[1].x), Math.min(pts[0].z, pts[1].z), Math.max(pts[0].x, pts[1].x), Math.max(pts[0].z, pts[1].z), h, opaque);
  }

  collide(p: { x: number; z: number }, r: number, feetY: number): boolean {
    let hit = false;
    for (let it = 0; it < 2; it++) {
      this.stampN++;
      const ix0 = this.cell(p.x - r), ix1 = this.cell(p.x + r), iz0 = this.cell(p.z - r), iz1 = this.cell(p.z + r);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const l = this.grid.get(this.key(ix, iz));
        if (!l) continue;
        for (const s of l) {
          if (s.stamp === this.stampN || !s.solid) continue;
          s.stamp = this.stampN;
          if (feetY >= s.h) continue;
          if (s.kind === 0) {
            const nx = clamp(p.x, s.x0, s.x1), nz = clamp(p.z, s.z0, s.z1);
            const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
            if (d2 < r * r) {
              if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d); }
              else {
                const l0 = p.x - s.x0, r0 = s.x1 - p.x, t0 = p.z - s.z0, b0 = s.z1 - p.z;
                const m = Math.min(l0, r0, t0, b0);
                if (m === l0) p.x = s.x0 - r; else if (m === r0) p.x = s.x1 + r; else if (m === t0) p.z = s.z0 - r; else p.z = s.z1 + r;
              }
              hit = true;
            }
          } else {
            const dx = p.x - s.cx, dz = p.z - s.cz, d = Math.hypot(dx, dz), mr = r + s.r;
            if (d < mr) {
              if (d > 1e-6) { p.x += (dx / d) * (mr - d); p.z += (dz / d) * (mr - d); } else p.x += mr;
              hit = true;
            }
          }
        }
      }
    }
    const bx = this.bounds.x, bz = this.bounds.z;
    if (Math.abs(p.x) > bx) { p.x = Math.sign(p.x) * bx; hit = true; }
    if (Math.abs(p.z) > bz) { p.z = Math.sign(p.z) * bz; hit = true; }
    return hit;
  }

  isOpen(x: number, z: number, r: number): boolean {
    const p = { x, z };
    this.collide(p, r, 0);
    return Math.abs(p.x - x) < 0.01 && Math.abs(p.z - z) < 0.01 && !this.inBush(x, z);
  }

  inBush(x: number, z: number): Solid | null {
    const l = this.grid.get(this.key(this.cell(x), this.cell(z)));
    if (!l) return null;
    for (const s of l) if (s.bush && Math.hypot(x - s.cx, z - s.cz) < s.r * 0.88) return s;
    return null;
  }

  los(ax: number, az: number, bx: number, bz: number): boolean {
    this.stampN++;
    const ix0 = this.cell(Math.min(ax, bx)), ix1 = this.cell(Math.max(ax, bx));
    const iz0 = this.cell(Math.min(az, bz)), iz1 = this.cell(Math.max(az, bz));
    const dx = bx - ax, dz = bz - az;
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const l = this.grid.get(this.key(ix, iz));
      if (!l) continue;
      for (const s of l) {
        if (s.stamp === this.stampN || !s.opaque) continue;
        s.stamp = this.stampN;
        if (s.kind === 0) {
          let t0 = 0, t1 = 1, ok = true;
          for (let ax2 = 0; ax2 < 2 && ok; ax2++) {
            const o = ax2 === 0 ? ax : az, d = ax2 === 0 ? dx : dz;
            const lo = ax2 === 0 ? s.x0 : s.z0, hi = ax2 === 0 ? s.x1 : s.z1;
            if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) ok = false; }
            else {
              let a = (lo - o) / d, b = (hi - o) / d;
              if (a > b) { const t = a; a = b; b = t; }
              t0 = Math.max(t0, a); t1 = Math.min(t1, b);
              if (t0 > t1) ok = false;
            }
          }
          if (ok) return false;
        } else {
          if (s.bush) {
            const ra = s.r * 0.9;
            if (Math.hypot(ax - s.cx, az - s.cz) < ra || Math.hypot(bx - s.cx, bz - s.cz) < ra) continue;
          }
          const len2 = dx * dx + dz * dz;
          let t = len2 > 0 ? ((s.cx - ax) * dx + (s.cz - az) * dz) / len2 : 0;
          t = clamp(t, 0, 1);
          if (Math.hypot(ax + dx * t - s.cx, az + dz * t - s.cz) < s.r) return false;
        }
      }
    }
    return true;
  }

  randomRoadPoint(rng: RNG): { x: number; z: number } {
    if (rng.chance(0.5)) {
      return { x: rng.range(this.xr[0], this.xr[3]), z: this.zr[rng.int(0, 2)] + rng.range(-2.5, 2.5) };
    }
    return { x: this.xr[rng.int(0, 3)] + rng.range(-2.5, 2.5), z: rng.range(this.zr[0], this.zr[2]) };
  }

  // ---------- building ----------
  private build() {
    const r = this.rng;
    const tex = this.tex;
    const B = new Batch();
    const xr = this.xr, zr = this.zr;
    const SW = 2, RW = 4.5;

    // roads (asphalt)
    const roadH = 0.04;
    for (let j = 0; j < 3; j++) {
      const x0 = xr[0] - RW - 0.5, x1 = xr[3] + RW + 0.5;
      B.box("asphalt", (x0 + x1) / 2, roadH / 2, zr[j], x1 - x0, roadH, RW * 2, 0x8a8d92);
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const z0 = zr[j] + RW, z1 = zr[j + 1] - RW;
      B.box("asphalt", xr[i], roadH / 2, (z0 + z1) / 2, RW * 2, roadH, z1 - z0, 0x8a8d92);
    }
    // centre dashes
    for (let j = 0; j < 3; j++) for (let x = xr[0] - 2; x < xr[3] + 2; x += 6) {
      if (xr.some((v) => Math.abs(x + 1.5 - v) < 6.2)) continue;
      B.box("plain", x + 1.5, 0.05, zr[j], 3, 0.012, 0.14, 0x9a8420);
    }
    for (let i = 0; i < 4; i++) for (let z = zr[0] + 4; z < zr[2]; z += 6) {
      if (zr.some((v) => Math.abs(z + 1.5 - v) < 6.2)) continue;
      B.box("plain", xr[i], 0.05, z + 1.5, 0.14, 0.012, 3, 0x9a8420);
    }

    // lots
    interface Lot { bx0: number; bx1: number; bz0: number; bz1: number; mid: number; lx0: number; lx1: number; row: number; j: number }
    const lots: Lot[] = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
      const bx0 = xr[i] + 6.5, bx1 = xr[i + 1] - 6.5, bz0 = zr[j] + 6.5, bz1 = zr[j + 1] - 6.5, mid = (bz0 + bz1) / 2;
      // sidewalks
      const cw = 0x9d9d98;
      B.box("concrete", (bx0 + bx1) / 2, 0.06, bz0 - SW / 2, bx1 - bx0 + SW * 2, 0.12, SW, cw);
      B.box("concrete", (bx0 + bx1) / 2, 0.06, bz1 + SW / 2, bx1 - bx0 + SW * 2, 0.12, SW, cw);
      B.box("concrete", bx0 - SW / 2, 0.06, mid, SW, 0.12, bz1 - bz0, cw);
      B.box("concrete", bx1 + SW / 2, 0.06, mid, SW, 0.12, bz1 - bz0, cw);
      for (let k = 0; k < 3; k++) for (let row = 0; row < 2; row++) {
        lots.push({ bx0, bx1, bz0, bz1, mid, lx0: bx0 + 28 * k, lx1: bx0 + 28 * (k + 1), row, j });
      }
    }
    r.shuffle(lots);
    const houseLots = lots.slice(0, 30);
    const emptyLots = lots.slice(30);

    const bushSpots: { x: number; z: number; r: number }[] = [];
    const treeSpots: { x: number; z: number; s: number }[] = [];
    const glowPts: { x: number; y: number; z: number; c: number; s: number }[] = [];
    const houseBoxes: { x0: number; z0: number; x1: number; z1: number }[] = [];

    const glassMats = ["glass_dark", "glass_warm", "glass_tv0", "glass_tv1", "glass_tv2"];
    const sidingCols = [0xe6dcc0, 0xd8d2c4, 0xb8c4cc, 0xc9b99a, 0xe9e6dc, 0xa9bda3, 0xcfc0a8, 0x9fb0be, 0xdcc9a3, 0xc5a98c];
    const roofCols = [0x4a4744, 0x3a3836, 0x5a4a40, 0x2f3a36, 0x55504a];
    const doorCols = [0x7a1f1a, 0x1f3f6b, 0x3b5a3a, 0x5a3a22, 0x222222];
    const carCols = [0x8c1d1d, 0x1d3a6b, 0xc9c9c9, 0x22252a, 0x4a6a3a, 0x7a7d80, 0x6b5a2a];

    houseLots.forEach((lot, idx) => {
      const north = lot.row === 0;
      const W = r.range(9.5, 12), D = r.range(7.6, 9), H = 2.6;
      const GW = 5.4, GD = D - 0.5, GH = 2.45;
      const s = r.chance(0.5) ? 1 : -1; // garage side (local x)
      const TW = W + GW;
      const setback = r.range(8.2, 10);
      const hx = (lot.lx0 + lot.lx1) / 2 + r.range(-2, 2);
      const hz = north ? lot.bz0 + setback + D / 2 : lot.bz1 - setback - D / 2;
      const rot = north ? Math.PI : 0;
      B.frame.makeRotationY(rot).setPosition(hx, 0, hz);
      const fx = Math.sin(rot), fz = Math.cos(rot);
      const bodyCx = -s * GW / 2;
      const gcx = bodyCx + s * (W / 2 + GW / 2);
      const wall = r.pick(sidingCols);
      const roofC = r.pick(roofCols);
      const trim = 0xd8d8d0;

      // foundation + walls
      B.box("concrete", bodyCx, 0.2, 0, W + 0.1, 0.4, D + 0.1, 0x777772);
      B.box("siding", bodyCx, H / 2, 0, W, H, D, wall);
      B.box("concrete", gcx, 0.15, D / 2 - GD / 2, GW + 0.1, 0.3, GD + 0.1, 0x777772);
      B.box("siding", gcx, GH / 2, D / 2 - GD / 2, GW, GH, GD, wall);
      this.addLocalBox(B, bodyCx, 0, W, D, 3.4);
      this.addLocalBox(B, gcx, D / 2 - GD / 2, GW, GD, 3.2);

      // roofs (gable, ridge along local x)
      const gable = (cx: number, cz: number, w: number, d: number, base: number, rise: number) => {
        const ov = 0.55, run = d / 2 + ov;
        const drop = rise * (run / (d / 2)) - rise;
        const len = Math.hypot(run, rise + drop);
        const th = Math.atan2(rise + drop, run);
        const ye = base + rise - (rise + drop);
        const yc = (base + rise + ye) / 2 + 0.06;
        B.box("roof", cx, yc, cz + run / 2, w + ov * 2, 0.14, len, roofC, 0, th);
        B.box("roof", cx, yc, cz - run / 2, w + ov * 2, 0.14, len, roofC, 0, -th);
        B.box("roof", cx, base + rise + 0.1, cz, w + ov * 2, 0.16, 0.3, roofC);
        for (const sx of [-1, 1]) {
          const x = cx + sx * (w / 2 + 0.01);
          B.tri("siding", [x, base, cz - d / 2], [x, base, cz + d / 2], [x, base + rise, cz], wall, [sx, 0, 0]);
        }
      };
      gable(bodyCx, 0, W, D, H, 1.55);
      gable(gcx, D / 2 - GD / 2, GW, GD, GH, 1.1);
      if (r.chance(0.6)) B.box("concrete", bodyCx - s * W * 0.25, H + 1.7, -D * 0.2, 0.8, 2.2, 0.8, 0x6e4a3c);

      // door + porch
      const slots = [-W / 3, 0, W / 3];
      let doorSlot = r.int(0, 2);
      if (s === 1 && doorSlot === 2) doorSlot = 1;
      if (s === -1 && doorSlot === 0) doorSlot = 1;
      const doorX = bodyCx + slots[doorSlot];
      B.box("plain", doorX, 1.05, D / 2 + 0.04, 1.0, 2.1, 0.08, r.pick(doorCols));
      B.box("plain", doorX, 1.05, D / 2 + 0.02, 1.2, 2.25, 0.05, trim);
      B.box("concrete", doorX, 0.1, D / 2 + 0.9, 3.0, 0.2, 1.8, 0x8c8c88);
      B.box("concrete", doorX, 0.05, D / 2 + 2.05, 1.6, 0.1, 0.5, 0x8c8c88);
      for (const px of [-1.3, 1.3]) B.box("plain", doorX + px, 1.3, D / 2 + 1.6, 0.14, 2.5, 0.14, trim);
      B.box("roof", doorX, 2.58, D / 2 + 1.0, 3.4, 0.12, 2.2, roofC, 0, 0.07);
      if (r.chance(0.55)) {
        B.box("glass_warm", doorX, 2.35, D / 2 + 1.5, 0.3, 0.1, 0.3, 0xffe0a0);
        const w = B.toWorld(doorX, D / 2 + 1.5);
        glowPts.push({ x: w.x, y: 2.3, z: w.z, c: 0xffc070, s: 4.5 });
      }

      // windows
      const houseWins: { x: number; z: number; y: number }[] = [];
      const win = (lx: number, lz: number, ny: "z" | "x", y: number, ww: number, hh: number) => {
        const roll = r.next();
        const key = roll < 0.4 ? "glass_warm" : roll < 0.52 ? glassMats[2 + r.int(0, 2)] : "glass_dark";
        const zOff = ny === "z" ? 0.05 : 0;
        if (ny === "z") {
          B.box("plain", lx, y, lz + 0.03, ww + 0.25, hh + 0.25, 0.08, trim);
          B.box(key, lx, y, lz + 0.09 + zOff, ww, hh, 0.04, 0xffffff);
          B.box("plain", lx, y, lz + 0.13, 0.05, hh, 0.03, trim);
          const wq = B.toWorld(lx, lz + 0.16);
          houseWins.push({ x: wq.x, z: wq.z, y });
        } else {
          const sg = lx > bodyCx ? 1 : -1;
          B.box("plain", lx + sg * 0.03, y, lz, 0.08, hh + 0.25, ww + 0.25, trim);
          B.box(key, lx + sg * 0.09, y, lz, 0.04, hh, ww, 0xffffff);
        }
        if (key === "glass_warm" || key.startsWith("glass_tv")) {
          const wp = B.toWorld(ny === "z" ? lx : lx + (lx > bodyCx ? 0.6 : -0.6), ny === "z" ? lz + 0.7 : lz);
          glowPts.push({ x: wp.x, y, z: wp.z, c: key === "glass_warm" ? 0xffb347 : 0x5a9bff, s: key === "glass_warm" ? 5 : 4.2 });
        }
      };
      slots.forEach((sx, k) => { if (k !== doorSlot) win(bodyCx + sx, D / 2, "z", 1.55, 1.5, 1.1); });
      win(bodyCx - s * W / 2, -D / 4, "x", 1.55, 1.4, 1.1);
      win(bodyCx - s * W / 2, D / 4, "x", 1.55, 1.4, 1.1);
      for (const bx of [-W / 4, W / 4]) {
        // back windows (face -z)
        const key = r.chance(0.3) ? "glass_warm" : "glass_dark";
        B.box("plain", bodyCx + bx, 1.55, -D / 2 - 0.03, 1.75, 1.35, 0.08, trim);
        B.box(key, bodyCx + bx, 1.55, -D / 2 - 0.09, 1.5, 1.1, 0.04, 0xffffff);
      }

      // garage door
      const gdw = GW - 0.9;
      B.box("plain", gcx, 1.05, D / 2 + 0.04, gdw, 2.1, 0.08, r.chance(0.5) ? 0xe2dccb : 0xb8b4a8);
      for (let k = 0; k < 4; k++) B.box("plain", gcx, 0.4 + k * 0.5, D / 2 + 0.09, gdw, 0.04, 0.02, 0x555555);
      // driveway
      const dvLen = setback + 2.4;
      B.box("concrete", gcx, 0.075, D / 2 + dvLen / 2, GW - 0.4, 0.15, dvLen, 0xa8a8a2);
      // front walk
      B.box("concrete", doorX, 0.04, D / 2 + 1.8 + (setback - 1.8) / 2 + 0.3, 1.1, 0.08, setback - 1.8 + 0.6, 0x9a9a95);

      // car in the drive
      if (r.chance(0.5)) {
        const cc = r.pick(carCols), cz = D / 2 + 4.6;
        B.box("plain", gcx, 0.62, cz, 1.85, 0.7, 4.3, cc);
        B.box("plain", gcx, 1.2, cz - 0.2, 1.65, 0.55, 2.3, cc);
        B.box("glass_dark", gcx, 1.2, cz - 0.2, 1.68, 0.42, 2.0, 0xffffff);
        for (const wx of [-0.95, 0.95]) for (const wz of [-1.35, 1.35]) B.box("plain", gcx + wx, 0.33, cz + wz, 0.25, 0.66, 0.66, 0x111111);
        this.addLocalBox(B, gcx, cz, 1.9, 4.4, 1.5, false);
      }
      // hoop
      if (r.chance(0.25)) {
        const hxl = gcx + s * (GW / 2 + 0.2);
        B.box("plain", hxl, 1.6, D / 2 + dvLen - 1.2, 0.1, 3.2, 0.1, 0x333333);
        B.box("plain", hxl, 3.0, D / 2 + dvLen - 1.2 - 0.3, 1.2, 0.8, 0.06, 0xdddddd, Math.PI / 2);
      }
      // trash cans
      if (r.chance(0.5)) {
        const tx = gcx + s * (GW / 2 + 0.7), tz = D / 2 - 0.6;
        B.cyl("plain", tx, 0, tz, 0.35, 0.3, 1.0, 0x2f4a3a);
        const w = B.toWorld(tx, tz);
        this.addCircle(w.x, w.z, 0.35, 1.0, false);
      }
      // mailbox
      {
        const mx = doorX + 2.3, mz = D / 2 + setback - 0.5;
        B.box("wood", mx, 0.55, mz, 0.1, 1.1, 0.1, 0x4a3a2a);
        B.box("plain", mx, 1.2, mz, 0.24, 0.26, 0.55, 0x222a33);
        const w = B.toWorld(mx, mz);
        this.addCircle(w.x, w.z, 0.2, 1.2, false);
      }

      // collect world data
      const door = B.toWorld(doorX, D / 2 + 2.2);
      const interior = B.toWorld(bodyCx, 0);
      const spots: { x: number; z: number }[] = [];
      for (let k = 0; k < 3; k++) {
        for (let tries = 0; tries < 10; tries++) {
          const lx = bodyCx + r.range(-W / 2 - 2, W / 2 + 2);
          const lz = D / 2 + r.range(3.2, setback - 1.5);
          if (Math.abs(lx - gcx) < GW / 2 + 1.2 && lz > D / 2 + 1) continue; // not on the drive
          if (Math.abs(lx - doorX) < 1.6 && lz < D / 2 + 3.5) continue;
          spots.push(B.toWorld(lx, lz));
          break;
        }
      }
      if (!spots.length) spots.push(B.toWorld(bodyCx - s * 2, D / 2 + 4));
      const streetName = north ? this.streetsH[lot.j] : this.streetsH[lot.j + 1];
      this.houses.push({
        id: idx, x: hx, z: hz, rot, fx, fz, w: TW, d: D, door, interior, spots, windows: houseWins, street: streetName, number: r.int(101, 989),
      });

      // loot spots: porch, yard, drive edge, back yard, beside garage
      const lootLocal: [number, number, number][] = [
        [doorX + (r.chance(0.5) ? 1 : -1) * 0.9, D / 2 + 1.1, 0.2],
        [bodyCx + r.range(-W / 2, W / 2), D / 2 + r.range(3.5, setback - 1.8), 0],
        [gcx + s * (GW / 2 + 1.0), D / 2 + r.range(1.5, 4), 0],
        [bodyCx + r.range(-W / 2, W / 2), -D / 2 - r.range(1.5, 5), 0],
      ];
      for (const [lx, lz, ly] of lootLocal) if (r.chance(0.55)) {
        const w = B.toWorld(lx, lz);
        this.lootSpots.push({ x: w.x, y: ly, z: w.z });
      }

      // bushes along the foundation and in the yard
      const nb = r.int(4, 7);
      for (let k = 0; k < nb; k++) {
        const along = k < 4;
        const lx = along ? bodyCx - W / 2 + 0.6 + (k + r.next() * 0.5) * (W / 4) : bodyCx + r.range(-W / 2 - 4, W / 2 + 4);
        const lz = along ? D / 2 + 0.95 : D / 2 + r.range(2.5, setback - 1);
        if (Math.abs(lx - doorX) < 1.9 && lz < D / 2 + 3) continue;
        if (Math.abs(lx - gcx) < GW / 2 + 0.3 && lz > D / 2 + 0.5) continue;
        const w = B.toWorld(lx, lz);
        bushSpots.push({ x: w.x, z: w.z, r: along ? r.range(0.75, 1.0) : r.range(0.9, 1.4) });
      }
      // back-yard trees
      for (let k = 0; k < 2; k++) if (r.chance(0.6)) {
        const lx = r.range(lot.lx0 + 3, lot.lx1 - 3);
        const lz = north ? r.range(hz + D / 2 + 2.5, lot.mid - 2) : r.range(lot.mid + 2, hz - D / 2 - 2.5);
        if (north ? lz < hz + D / 2 + 2 : lz > hz - D / 2 - 2) continue;
        treeSpots.push({ x: lx, z: lz, s: r.range(0.9, 1.5) });
      }
      houseBoxes.push({ x0: hx - 12, z0: hz - 8, x1: hx + 12, z1: hz + 8 });
    });
    B.frame.identity();

    // empty lots: trees and junk
    for (const lot of emptyLots) {
      for (let k = 0; k < 4; k++) {
        treeSpots.push({ x: r.range(lot.lx0 + 3, lot.lx1 - 3), z: lot.row === 0 ? r.range(lot.bz0 + 4, lot.mid - 2) : r.range(lot.mid + 2, lot.bz1 - 4), s: r.range(0.9, 1.7) });
      }
      for (let k = 0; k < 2; k++) {
        bushSpots.push({ x: r.range(lot.lx0 + 3, lot.lx1 - 3), z: lot.row === 0 ? r.range(lot.bz0 + 3, lot.mid - 3) : r.range(lot.mid + 3, lot.bz1 - 3), r: r.range(1, 1.6) });
      }
      if (r.chance(0.6)) this.lootSpots.push({ x: r.range(lot.lx0 + 4, lot.lx1 - 4), y: 0, z: lot.row === 0 ? lot.bz0 + 7 : lot.bz1 - 7 });
    }

    // fences (privacy, 1.9m)
    const fenceH = 1.9;
    const fence = (x0: number, z0: number, x1: number, z1: number) => {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = Math.abs(x1 - x0) + 0.1, sz = Math.abs(z1 - z0) + 0.1;
      B.box("wood", cx, fenceH / 2, cz, sx, fenceH, sz, 0x9a8a78);
      B.box("wood", cx, fenceH + 0.04, cz, sx + 0.1, 0.08, sz + 0.1, 0x6a5a48);
      this.addBox(cx - sx / 2, cz - sz / 2, cx + sx / 2, cz + sz / 2, fenceH, true);
    };
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
      const bx0 = xr[i] + 6.5, bx1 = xr[i + 1] - 6.5, bz0 = zr[j] + 6.5, bz1 = zr[j + 1] - 6.5, mid = (bz0 + bz1) / 2;
      for (let k = 0; k < 3; k++) if (r.chance(0.75)) fence(bx0 + 28 * k + 0.3, mid, bx0 + 28 * (k + 1) - 0.3, mid);
      for (let m = 0; m < 4; m++) {
        const x = bx0 + 28 * m;
        const outer = m === 0 || m === 3;
        const px = m === 0 ? x + 0.3 : m === 3 ? x - 0.3 : x;
        if (r.chance(outer ? 0.35 : 0.6)) fence(px, bz0 + 12, px, mid);
        if (r.chance(outer ? 0.35 : 0.6)) fence(px, mid, px, bz1 - 12);
      }
    }

    // poles, lamps, wires
    const poleCol = 0x3a2c20;
    const wireSets: number[] = [];
    const addPole = (px: number, pz: number, dirx: number, dirz: number, acrossX: boolean, flicker: boolean) => {
      B.cyl("wood", px, 0, pz, 0.13, 0.19, 9, poleCol, 8);
      this.addCircle(px, pz, 0.2, 9, false);
      B.box("wood", px, 8.55, pz, acrossX ? 2.4 : 0.16, 0.16, acrossX ? 0.16 : 2.4, poleCol);
      B.box("wood", px + dirx * 0.9, 7.85, pz + dirz * 0.9, dirx !== 0 ? 1.8 : 0.1, 0.1, dirz !== 0 ? 1.8 : 0.1, 0x2a2a2a);
      const lx = px + dirx * 1.8, lz = pz + dirz * 1.8;
      B.box("lamp", lx, 7.75, lz, 0.7, 0.14, 0.7, 0xffffff);
      B.box("plain", lx, 7.9, lz, 0.8, 0.1, 0.8, 0x222222);
      this.lamps.push({ x: lx, y: 7.7, z: lz, flicker });
    };
    const lines: { x: number; z: number; ax: boolean }[][] = [];
    let flickerPick = r.int(3, 30);
    let lampCount = 0;
    for (let j = 0; j < 3; j++) {
      const side = j === 2 ? -1 : 1;
      const line: { x: number; z: number; ax: boolean }[] = [];
      for (let k = 0; k < 9; k++) {
        const x = -138 + k * 34.5;
        if (xr.some((v) => Math.abs(x - v) < 9)) continue;
        const z = zr[j] + side * 7.2;
        addPole(x, z, 0, -side, false, ++lampCount === flickerPick);
        line.push({ x, z, ax: false });
      }
      lines.push(line);
    }
    for (let i = 0; i < 4; i++) {
      const side = i === 3 ? -1 : 1;
      const line: { x: number; z: number; ax: boolean }[] = [];
      for (let k = 0; k < 5; k++) {
        const z = -72 + k * 36;
        if (zr.some((v) => Math.abs(z - v) < 9)) continue;
        const x = xr[i] + side * 7.2;
        addPole(x, z, -side, 0, true, ++lampCount === flickerPick);
        line.push({ x, z, ax: true });
      }
      lines.push(line);
    }
    flickerPick = 0;
    for (const line of lines) for (let k = 0; k + 1 < line.length; k++) {
      const a = line[k], b = line[k + 1];
      for (const off of [-0.9, 0, 0.9]) {
        const ox = a.ax ? off : 0, oz = a.ax ? 0 : off;
        const seg = 10;
        let px = a.x + ox, py = 8.5, pz = a.z + oz;
        for (let s = 1; s <= seg; s++) {
          const t = s / seg;
          const nx = a.x + ox + (b.x - a.x) * t, nz = a.z + oz + (b.z - a.z) * t;
          const ny = 8.5 - 0.9 * 4 * t * (1 - t);
          wireSets.push(px, py, pz, nx, ny, nz);
          px = nx; py = ny; pz = nz;
        }
      }
    }
    // street signs at every intersection
    const signMats: THREE.Material[] = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const sx = xr[i] + (i === 3 ? -7.6 : 7.6), sz = zr[j] + (j === 2 ? -7.6 : 7.6);
      B.cyl("plain", sx, 0, sz, 0.05, 0.05, 2.9, 0x666a6e, 6);
      this.addCircle(sx, sz, 0.1, 3, false);
      const mV = new THREE.MeshBasicMaterial({ map: signTexture(this.streetsV[i]), color: 0x9fb09f });
      const mH = new THREE.MeshBasicMaterial({ map: signTexture(this.streetsH[j]), color: 0x9fb09f });
      signMats.push(mV, mH);
      const g1 = new THREE.PlaneGeometry(1.1, 0.28), g2 = new THREE.PlaneGeometry(1.1, 0.28);
      const p1 = new THREE.Mesh(g1, mH); p1.position.set(sx, 2.85, sz); // street runs along x -> faces z
      const p1b = p1.clone(); p1b.rotation.y = Math.PI;
      const p2 = new THREE.Mesh(g2, mV); p2.position.set(sx, 2.55, sz); p2.rotation.y = Math.PI / 2;
      const p2b = p2.clone(); p2b.rotation.y = -Math.PI / 2;
      for (const p of [p1, p1b, p2, p2b]) { p.position.x += 0; this.group.add(p); }
      p1.position.z += 0.03; p1b.position.z -= 0.03; p2.position.x += 0.03; p2b.position.x -= 0.03;
    }

    // ---------- materials + meshes ----------
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
    const mats: Record<string, THREE.Material> = {
      siding: std({ map: tex.siding, vertexColors: true, roughness: 0.92 }),
      roof: std({ map: tex.roof, vertexColors: true, roughness: 0.95 }),
      concrete: std({ map: tex.concrete, vertexColors: true, roughness: 0.85 }),
      asphalt: std({ map: tex.asphalt, roughnessMap: tex.asphaltRough, vertexColors: true, roughness: 1, metalness: 0.15 }),
      wood: std({ map: tex.wood, vertexColors: true, roughness: 0.95 }),
      plain: std({ vertexColors: true, roughness: 0.75, metalness: 0.1 }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xffb25a }),
      glass_dark: std({ color: 0x0a1118, roughness: 0.12, metalness: 0.6 }),
      glass_warm: std({ color: 0x1a1208, emissive: 0xffb04a, emissiveIntensity: 1.5, roughness: 0.4 }),
    };
    for (let k = 0; k < 3; k++) {
      const m = std({ color: 0x0a1018, emissive: 0x4a8dff, emissiveIntensity: 1.2, roughness: 0.4 });
      this.tvMats.push(m);
      mats["glass_tv" + k] = m;
    }
    const noShadow = new Set(["asphalt", "lamp", "glass_warm", "glass_dark", "glass_tv0", "glass_tv1", "glass_tv2"]);
    for (const [key, list] of B.geos) {
      if (!list.length) continue;
      const geo = mergeGeometries(list, false);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mats[key] ?? mats.plain);
      mesh.castShadow = !noShadow.has(key);
      mesh.receiveShadow = key !== "lamp";
      this.group.add(mesh);
      list.forEach((g) => g.dispose());
    }

    // ground
    tex.grass.repeat.set(300, 300);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200),
      std({ map: tex.grass, color: 0x9ab592, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);

    // power lines
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(wireSets), 3));
    this.group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2f2c })));

    // bushes (instanced)
    const bushGeo = new THREE.IcosahedronGeometry(1, 1);
    const bushMesh = new THREE.InstancedMesh(bushGeo, std({ color: 0xffffff, roughness: 1, flatShading: true }), bushSpots.length);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    bushSpots.forEach((b, i) => {
      const sy = b.r * r.range(0.78, 0.95);
      mtx.compose(new V3(b.x, sy * 0.85, b.z), q.setFromAxisAngle(new V3(0, 1, 0), r.range(0, 6)), new V3(b.r, sy, b.r));
      bushMesh.setMatrixAt(i, mtx);
      bushMesh.setColorAt(i, col.setHSL(r.range(0.3, 0.4), r.range(0.3, 0.5), r.range(0.06, 0.11)));
      this.bushes.push(this.addCircle(b.x, b.z, b.r, 1.6, true, false, true));
    });
    bushMesh.castShadow = true;
    bushMesh.receiveShadow = true;
    this.group.add(bushMesh);

    // trees: yard pines + woods
    const woodSpots: { x: number; z: number; s: number }[] = [];
    const occupied = new Map<number, number>();
    const occ = (x: number, z: number) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
    for (const t of treeSpots) { occupied.set(occ(t.x, t.z), 1); }
    const sp = this.spawnSetup(r);
    for (let n = 0; n < 5200 && woodSpots.length < 1100; n++) {
      const x = r.range(-262, 262), z = r.range(-182, 182);
      if (Math.abs(x) < 158 && Math.abs(z) < 90) continue;
      if (Math.hypot(x - sp.x, z - sp.z) < 7) continue;
      if (Math.hypot(x - this.saucerPos.x, z - this.saucerPos.z) < 9) continue;
      const k = occ(x, z);
      if (occupied.has(k)) continue;
      occupied.set(k, 1);
      woodSpots.push({ x, z, s: r.range(1.0, 2.1) });
    }
    const all = [...treeSpots, ...woodSpots];
    const trunk = new THREE.CylinderGeometry(0.2, 0.32, 2.6, 6).toNonIndexed();
    trunk.translate(0, 1.3, 0);
    const cone = (rad: number, h: number, y: number) => { const g = new THREE.ConeGeometry(rad, h, 8).toNonIndexed(); g.translate(0, y + h / 2, 0); return g; };
    const parts = [trunk, cone(2.4, 3.6, 1.8), cone(1.8, 3.2, 3.9), cone(1.15, 2.8, 6.0)];
    const colors = [0x3b2a1c, 0x1c3a24, 0x1f4128, 0x244a2c];
    parts.forEach((g, i) => {
      const c = new THREE.Color(colors[i]);
      const a = new Float32Array(g.attributes.position.count * 3);
      for (let k = 0; k < a.length; k += 3) { a[k] = c.r; a[k + 1] = c.g; a[k + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
      g.deleteAttribute("uv");
    });
    const treeGeo = mergeGeometries(parts, false)!;
    const treeMesh = new THREE.InstancedMesh(treeGeo, std({ vertexColors: true, roughness: 1, flatShading: true }), all.length);
    all.forEach((t, i) => {
      mtx.compose(new V3(t.x, 0, t.z), q.setFromAxisAngle(new V3(0, 1, 0), r.range(0, 6)), new V3(t.s, t.s * r.range(0.95, 1.2), t.s));
      treeMesh.setMatrixAt(i, mtx);
      treeMesh.setColorAt(i, col.setHSL(0.33, r.range(0.0, 0.2), r.range(0.8, 1.15) * 0.5 + 0.1));
      this.addCircle(t.x, t.z, 0.34 * t.s, 40, true, true);
    });
    treeMesh.castShadow = true;
    treeMesh.receiveShadow = false;
    this.group.add(treeMesh);

    // light pools on the ground + halo points
    const poolGeos: THREE.BufferGeometry[] = [];
    for (const l of this.lamps) {
      const g = new THREE.PlaneGeometry(17, 17);
      g.rotateX(-Math.PI / 2);
      g.translate(l.x - 0.0, 0.16, l.z);
      poolGeos.push(g);
    }
    const poolMesh = new THREE.Mesh(mergeGeometries(poolGeos, false)!, new THREE.MeshBasicMaterial({
      map: tex.glow, color: 0xff8a30, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    poolMesh.renderOrder = 2;
    this.group.add(poolMesh);

    const halo: { x: number; y: number; z: number; c: number; s: number }[] = [...glowPts];
    for (const l of this.lamps) halo.push({ x: l.x, y: l.y - 0.1, z: l.z, c: 0xff9a40, s: 15 });
    const hg = new THREE.BufferGeometry();
    hg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(halo.flatMap((h) => [h.x, h.y, h.z])), 3));
    hg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(halo.flatMap((h) => { const c = new THREE.Color(h.c); return [c.r, c.g, c.b]; })), 3));
    hg.setAttribute("size", new THREE.BufferAttribute(new Float32Array(halo.map((h) => h.s)), 1));
    const haloMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex.glow }, scale: { value: 600 } },
      vertexShader: `attribute float size; varying vec3 vC; uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = min(size*scale/(-mv.z), 220.); }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC*t.a*0.9, t.a); }`,
      vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const halos = new THREE.Points(hg, haloMat);
    halos.frustumCulled = false;
    this.group.add(halos);
    this.haloMat = haloMat;

    // wet road streaks
    const streakGeo = new THREE.PlaneGeometry(1, 1);
    streakGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < this.lamps.length; i++) {
      const m = new THREE.Mesh(streakGeo, new THREE.MeshBasicMaterial({
        map: tex.streak, color: 0xff9a45, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      m.renderOrder = 3;
      m.frustumCulled = false;
      this.lampStreaks.push(m);
      this.group.add(m);
    }

    // real lights: a small pool that follows the player
    for (let i = 0; i < 5; i++) {
      const pl = new THREE.PointLight(0xff9a40, 0, 48, 1.6);
      this.lampLights.push(pl);
      this.group.add(pl);
    }
    void houseBoxes;
  }

  private spawnSetup(r: RNG): { x: number; z: number } {
    const side = r.int(0, 3);
    const xr = this.xr, zr = this.zr;
    let x = 0, z = 0, dx = 0, dz = 0;
    if (side === 0) { x = xr[0] + 2.5; z = r.range(-45, 45); dx = 1; }
    else if (side === 1) { x = xr[3] - 2.5; z = r.range(-45, 45); dx = -1; }
    else if (side === 2) { z = zr[0] + 2.5; x = r.range(-90, 90); dz = 1; }
    else { z = zr[2] - 2.5; x = r.range(-90, 90); dz = -1; }
    this.spawn = { x, z, yaw: Math.atan2(-dx, -dz) };
    // saucer hovers in the woods behind the spawn
    const lat = r.range(-18, 18);
    this.saucerPos.set(x - dx * 62 + (dz !== 0 ? lat : 0), 34, z - dz * 62 + (dx !== 0 ? lat : 0));
    return { x, z };
  }

  setHaloScale(viewportH: number, fovDeg: number) {
    if (this.haloMat) this.haloMat.uniforms.scale.value = viewportH / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  update(t: number, dt: number, cam: THREE.Camera) {
    // TV flicker
    this.tvMats.forEach((m, i) => {
      const n = Math.sin(t * (9 + i * 4.3)) * 0.5 + Math.sin(t * (23 + i * 7.1) + i) * 0.5;
      const jump = Math.sin(t * (1.7 + i) + i * 3) > 0.85 ? 0.5 : 0;
      m.emissiveIntensity = 0.7 + 0.5 * n + jump;
      const hue = 0.57 + 0.03 * Math.sin(t * 3 + i);
      m.emissive.setHSL(hue, 0.9, 0.55);
    });
    const cp = cam.position;
    // light pool reassign
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.2;
      const arr = this.lamps.map((l, i) => ({ i, d: Math.hypot(l.x - cp.x, l.z - cp.z) })).sort((a, b) => a.d - b.d);
      this.lampActive = arr.slice(0, this.lampLights.length).map((a) => a.i);
      this.lampActive.forEach((li, k) => {
        const l = this.lamps[li];
        this.lampLights[k].position.set(l.x, l.y - 0.2, l.z);
      });
    }
    this.lampActive.forEach((li, k) => {
      const l = this.lamps[li];
      const f = l.flicker ? (Math.sin(t * 31) > 0.2 && Math.sin(t * 7.3 + 1) > -0.3 ? 1 : 0.08) : 1;
      this.lampLights[k].intensity = 55 * f;
    });
    // streaks
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i], m = this.lampStreaks[i];
      const dx = cp.x - l.x, dz = cp.z - l.z, d = Math.hypot(dx, dz);
      if (d < 5 || d > 150) { m.visible = false; continue; }
      m.visible = true;
      const len = clamp(d * 0.5, 4, 26);
      const ux = dx / d, uz = dz / d;
      m.position.set(l.x + ux * len * 0.5, 0.17, l.z + uz * len * 0.5);
      m.rotation.y = Math.atan2(-ux, -uz);
      m.scale.set(1.5 + d * 0.012, 1, len);
      const flick = l.flicker ? (Math.sin(t * 31) > 0.2 ? 1 : 0.1) : 1;
      (m.material as THREE.MeshBasicMaterial).opacity = 0.45 * flick * clamp(d / 14, 0.3, 1);
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
    });
  }
}

export function makeSky(): { mesh: THREE.Mesh; stars: THREE.Points } {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {},
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0., 1.);
        vec3 hor = vec3(0.045,0.095,0.07);
        vec3 zen = vec3(0.004,0.016,0.012);
        vec3 col = mix(hor, zen, pow(h, 0.5));
        vec2 uv = vec2(atan(d.z, d.x)*6.0, asin(clamp(d.y,-1.,1.))*6.0);
        vec2 g = floor(uv*18.); vec2 f = fract(uv*18.)-0.5;
        float rr = hash(g);
        if (rr > 0.9) {
          vec2 o = (vec2(hash(g+1.7), hash(g+3.1))-0.5)*0.5;
          float s = smoothstep(0.13, 0.0, length(f-o)) * (rr-0.9)*10.;
          col += vec3(0.7,0.85,0.8) * s * smoothstep(0.08, 0.4, d.y) * 1.6;
        }
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, stars: new THREE.Points() };
}

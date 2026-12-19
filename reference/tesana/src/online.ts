import * as THREE from "three";
import type { Game } from "./main";
import { makeBubble, beamConeMaterial, Hunter, HunterKind } from "./actors";
import { randomSeed, clamp } from "./util";
import { SHOUT_LINES, HUNTER_HINTS } from "./data";

// ---------------------------------------------------------------------------------------------
// Online rooms: up to four aliens share one town. Every player runs their own simulation of the
// neighbours, hunters and police; what is shared is the town, the target, the ship call, who is
// carrying the target and who made it out.
// ---------------------------------------------------------------------------------------------

export type Mode = "together" | "rival";
export const MODE_INFO: Record<Mode, { name: string; short: string; blurb: string }> = {
  together: {
    name: "Abduct together", short: "Co-op",
    blurb: "One squad, one target. If any of you beams up with the target, everybody wins. Careful: whoever calls the ship brings the hunters and police down on the whole squad.",
  },
  rival: {
    name: "Rival abductors", short: "Race",
    blurb: "Same town, same target, one winner. The first alien to beam up with the target wins. You can snatch the target from a rival's hands with [E].",
  },
};
const MAXP = 4;
const COLORS = [0x62ffa0, 0xff7ad9, 0x6ac8ff, 0xffd35a];
const CSS_COLORS = ["#62ffa0", "#ff7ad9", "#6ac8ff", "#ffd35a"];
const SYL = ["Zorp", "Glim", "Vexa", "Nubb", "Quark", "Blorb", "Xyl", "Mog", "Plix", "Zibb", "Krell", "Yorp", "Wib", "Snor"];
const S_PLAY = 0, S_CAUGHT = 1, S_BAILED = 2, S_OUT = 3;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const cleanName = (n: unknown) => (typeof n === "string" ? n.replace(/[^A-Za-z0-9 \-]/g, "").trim().slice(0, 14) : "") || "Alien";
function modeFromName(n: unknown): Mode | null {
  return (Object.keys(MODE_INFO) as Mode[]).find((m) => MODE_INFO[m].name === n) ?? null;
}
function callsign(): string {
  try {
    const k = localStorage.getItem("cew_callsign");
    if (k) return k;
  } catch { /* storage may be blocked */ }
  const n = `${SYL[Math.floor(Math.random() * SYL.length)]}-${10 + Math.floor(Math.random() * 90)}`;
  try { localStorage.setItem("cew_callsign", n); } catch { /* ignore */ }
  return n;
}

interface Peer {
  id: string; name: string; run: boolean; rid: number; hrid: number; s: number; car: boolean; age: number;
}
interface Sample { x: number; z: number; yaw: number; pitch: number; py: number; fl: boolean }

// ------------------------------------------------------------------ the other aliens
class Ghost {
  group = new THREE.Group();
  cur: Sample | null = null;
  colorIdx = -1;
  private rig = new THREE.Group();
  private cone: THREE.Mesh;
  private ring: THREE.MeshBasicMaterial;
  private suit: THREE.MeshStandardMaterial;
  private glow: THREE.SpriteMaterial;
  private buf: { t: number; x: number; z: number; yaw: number; pitch: number; py: number; fl: boolean }[] = [];
  private lastSeq = -1;
  private walk = 0;
  private lx = 0; private lz = 0; private had = false;

  constructor(glowTex: THREE.Texture, coneGeo: THREE.BufferGeometry) {
    const skin = new THREE.MeshStandardMaterial({ color: 0x8fa59a, roughness: 0.7 });
    this.suit = new THREE.MeshStandardMaterial({ color: 0x1a2a24, roughness: 0.8, emissive: 0x62ffa0, emissiveIntensity: 0.35 });
    const eye = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.15, metalness: 0.6 });
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
      const me = new THREE.Mesh(geo, m);
      me.position.set(x, y, z); me.scale.set(sx, sy, sz); me.castShadow = true;
      this.rig.add(me); return me;
    };
    add(new THREE.CapsuleGeometry(0.24, 0.8, 4, 10), this.suit, 0, 0.85, 0);
    const leg = new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8);
    add(leg, skin, -0.1, 0.25, 0); add(leg, skin, 0.1, 0.25, 0);
    const arm = new THREE.CapsuleGeometry(0.05, 0.5, 3, 6);
    const aL = add(arm, skin, -0.3, 0.95, 0); aL.rotation.z = 0.25;
    const aR = add(arm, skin, 0.3, 1.0, -0.1); aR.rotation.set(-0.9, 0, -0.2);
    add(new THREE.SphereGeometry(0.3, 14, 10), skin, 0, 1.62, 0, 0.95, 1.2, 1);
    const eL = add(new THREE.SphereGeometry(0.11, 10, 8), eye, -0.13, 1.62, -0.26, 1, 1.7, 0.5); eL.rotation.z = -0.45;
    const eR = add(new THREE.SphereGeometry(0.11, 10, 8), eye, 0.13, 1.62, -0.26, 1, 1.7, 0.5); eR.rotation.z = 0.45;
    this.ring = new THREE.MeshBasicMaterial({ color: 0x62ffa0 });
    const tor = add(new THREE.TorusGeometry(0.24, 0.035, 6, 16), this.ring, 0, 1.3, 0); tor.rotation.x = Math.PI / 2; tor.castShadow = false;
    const torch = add(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d8 }), 0.3, 1.0, -0.3); torch.rotation.x = Math.PI / 2; torch.castShadow = false;
    this.glow = new THREE.SpriteMaterial({ map: glowTex, color: 0x62ffa0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    const sp = new THREE.Sprite(this.glow);
    sp.scale.set(2.4, 2.4, 1); sp.position.y = 1.5;
    this.rig.add(sp);
    this.cone = new THREE.Mesh(coneGeo, beamConeMaterial(0xfff0d8, 0.24, 30, false));
    this.cone.position.set(0.3, 1.0, -0.4);
    this.cone.frustumCulled = false;
    this.rig.add(this.cone);
    this.group.add(this.rig);
    this.group.visible = false;
  }

  setColor(i: number) {
    if (i === this.colorIdx) return;
    this.colorIdx = i;
    const c = COLORS[i % COLORS.length];
    this.suit.emissive.setHex(c); this.ring.color.setHex(c); this.glow.color.setHex(c);
  }

  ingest(d: Record<string, unknown>, now: number) {
    if (!num(d.x) || !num(d.y)) return;
    const seq = num(d.seq) ? d.seq : null;
    if (seq !== null) {
      if (seq <= this.lastSeq) return;
      if (this.lastSeq >= 0 && seq - this.lastSeq > 1) this.buf = []; // updates were dropped: snap, don't slide
      this.lastSeq = seq;
    }
    this.buf.push({ t: now, x: d.x, z: d.y, yaw: num(d.yaw) ? d.yaw : 0, pitch: num(d.pi) ? d.pi : 0, py: num(d.py) ? d.py : 0, fl: d.fl !== 0 });
    while (this.buf.length > 16) this.buf.shift();
    while (this.buf.length > 1 && this.buf[0].t < now - 2000) this.buf.shift();
  }

  clear() { this.buf = []; this.lastSeq = -1; this.cur = null; this.had = false; }
  get has(): boolean { return this.buf.length > 0; }

  /** where this alien is drawn right now: slightly in the past so network jitter never shows */
  step(now: number, dt: number, delayMs = 130) {
    const b = this.buf;
    if (!b.length) { this.cur = null; return; }
    const at = now - delayMs;
    let prev = b[0], next = b[b.length - 1];
    for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= at) { prev = b[i - 1]; next = b[i]; break; }
    const span = next.t - prev.t;
    let s: Sample;
    if (b.length === 1 || span <= 0 || at >= next.t) s = { x: next.x, z: next.z, yaw: next.yaw, pitch: next.pitch, py: next.py, fl: next.fl };
    else {
      const a = Math.max(0, Math.min(1, (at - prev.t) / span));
      let dy = next.yaw - prev.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      s = { x: prev.x + (next.x - prev.x) * a, z: prev.z + (next.z - prev.z) * a, yaw: prev.yaw + dy * a, pitch: prev.pitch + (next.pitch - prev.pitch) * a, py: prev.py + (next.py - prev.py) * a, fl: next.fl };
    }
    this.cur = s;
    const moved = this.had ? Math.hypot(s.x - this.lx, s.z - this.lz) : 0;
    this.lx = s.x; this.lz = s.z; this.had = true;
    if (moved > 0.01) this.walk += moved * 4;
    this.group.position.set(s.x, s.py, s.z);
    this.rig.rotation.y = s.yaw;
    this.rig.position.y = moved > 0.01 && s.py < 0.05 ? Math.abs(Math.sin(this.walk)) * 0.06 : 0;
    this.cone.rotation.x = s.pitch;
    this.cone.visible = s.fl;
    void dt;
  }
}

// ------------------------------------------------------------------ rooms
export class Online {
  available: boolean;
  unreachable = false;
  inRoom = false;
  dropIn = false;
  code: string | null = null;
  mode: Mode = "together";
  modeKnown = true;
  lobbyMode: Mode = "together";
  myId = "";
  myName = callsign();
  peers = new Map<string, Peer>();
  ghosts = new Map<string, Ghost>();
  carrier: string | null = null;
  status = S_PLAY;
  specId: string | null = null;
  specSkipped = false;

  private mp: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  private gctr = 0;
  private seq = 0;
  private poseT = 0;
  private stT = 0;
  private busy = false;
  private lobbyMsg = "";
  private rows: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  private bubble2 = makeBubble();
  private coneGeo: THREE.BufferGeometry;
  private memo = new Map<string, string>();
  private pings = new Map<string, { x: number; z: number; t: number; group: THREE.Group; mats: THREE.MeshBasicMaterial[] }>();
  private pingGeo = new THREE.CylinderGeometry(0.1, 0.1, 40, 8, 1, true).translate(0, 20, 0);
  private ringGeo = new THREE.RingGeometry(0.55, 0.85, 28).rotateX(-Math.PI / 2);
  private pingCd = 0;
  private shoutCd = 0;
  private lastPingIn = new Map<string, number>();
  // hunters run by squad-mates' games, drawn here as puppets
  private rh = new Map<number, { h: Hunter; owner: string; x: number; z: number; yaw: number; y: number; sp: number; search: boolean; tele: boolean; seen: number }>();
  private myHunters: { idx: number; x: number; z: number; yaw: number; y: number; sp: number; fl: number }[] = [];
  private hunterEv: [number, string][] = [];
  private huT = 0;
  private snagAt = new Map<string, number>();
  private hintShown = new Set<string>();

  constructor(private g: Game, private tesana: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    this.mp = tesana?.multiplayer;
    this.available = !!this.mp && this.mp.enabled === true;
    const cg = new THREE.ConeGeometry(Math.tan(0.3) * 30, 30, 20, 1, true);
    cg.translate(0, -15, 0);
    cg.rotateX(Math.PI / 2);
    this.coneGeo = cg;
    g.scene.add(this.bubble2);
    this.bubble2.visible = false;
    if (this.available) {
      try {
        this.mp.on((m: any) => { try { this.onMsg(m); } catch { /* a bad message must never stop the game */ } }); // eslint-disable-line @typescript-eslint/no-explicit-any
        this.mp.onStatus((s: any) => { try { this.onStatus(s); } catch { /* ignore */ } }); // eslint-disable-line @typescript-eslint/no-explicit-any
      } catch { this.available = false; }
    }
  }

  /** the Play Online button is only offered when rooms are really there */
  get canOffer(): boolean { return this.available && !this.unreachable; }
  get modeLabel(): string { return this.modeKnown ? MODE_INFO[this.mode].name : "Online room"; }
  get count(): number { return this.peers.size + 1; }

  // ---------------------------------------------------------------- sending
  private send(d: Record<string, unknown>) {
    if (!this.inRoom) return;
    try { this.mp.send(d); } catch { /* reconnecting: the next update replaces this one */ }
  }

  private sendSt() {
    const g = this.g;
    this.send({
      kind: "st", name: this.myName, ...(this.modeKnown ? { mode: this.mode } : {}),
      run: g.phase === "playing", rid: g.rid, age: Math.floor(g.time), s: this.status, car: g.carrying, g: this.gctr,
    });
  }

  private sendPose() {
    const g = this.g;
    this.send({ kind: "pose", rid: g.rid, x: r2(g.px), y: r2(g.pz), yaw: r2(g.yaw), pi: r2(g.pitch), py: r2(g.py), fl: g.flashOn ? 1 : 0, seq: ++this.seq });
  }

  // ---------------------------------------------------------------- lobby
  openLobby() {
    const g = this.g;
    g.ui.hideTitle();
    this.lobbyMsg = "";
    this.renderLobby();
    void this.refreshRooms();
  }

  closeLobby() {
    this.g.ui.q("#lobby").classList.remove("on");
    this.g.showTitle();
  }

  private async refreshRooms() {
    try { this.rows = (await this.mp.list()) ?? []; } catch { this.rows = []; }
    if (this.g.ui.q("#lobby").classList.contains("on")) this.renderLobby();
  }

  private renderLobby() {
    const el = this.g.ui.q("#lobby");
    const info = MODE_INFO[this.lobbyMode];
    const rooms = this.rows.filter((r) => r && r.public !== false);
    const list = rooms.length
      ? rooms.map((r, i) => {
        const n = typeof r.playerCount === "number" ? r.playerCount : (r.players?.length ?? 0);
        const cap = Number(r.maxPlayers) || MAXP;
        const full = r.status === "closed" || n >= cap;
        return `<div class="r"><span>${esc(String(r.name || "Open room"))} &middot; ${n}/${cap}</span><button class="btn alt sm" data-r="${i}" ${full ? "disabled" : ""}>${full ? "Full" : "Join"}</button></div>`;
      }).join("")
      : `<div class="shelf">No open rooms right now. Press Play with anyone to open one.</div>`;
    el.innerHTML = `<div class="card"><h2>Online Abductions &middot; up to ${MAXP} aliens</h2><h1>Pick a Mission</h1>
      <div class="row"><button class="btn ${this.lobbyMode === "together" ? "" : "alt"}" data-m="together">${MODE_INFO.together.name}</button><button class="btn ${this.lobbyMode === "rival" ? "" : "alt"}" data-m="rival">${MODE_INFO.rival.name}</button></div>
      <div class="detail">${esc(info.blurb)}</div>
      <div class="row"><button class="btn" id="lq">Play with anyone</button></div>
      <div class="shelf">With friends</div>
      <div class="row"><button class="btn alt" id="lc">Create room</button><button class="btn alt" id="lp">Create private room</button></div>
      <div class="row"><input class="code" id="lcode" maxlength="8" placeholder="ROOM CODE" autocomplete="off" spellcheck="false"><button class="btn alt" id="lj">Join with code</button></div>
      <div class="shelf">Open rooms <button class="btn alt sm" id="lr">Refresh</button></div>
      <div class="rooms">${list}</div>
      <div class="detail ${this.lobbyMsg ? "bad" : ""}" id="lmsg">${esc(this.lobbyMsg)}</div>
      <div class="row"><button class="btn alt" id="lb">Back</button></div></div>`;
    el.classList.add("on");
    const q = (s: string) => el.querySelector(s) as HTMLElement | null;
    const typed = () => ((q("#lcode") as HTMLInputElement).value || "").trim().toUpperCase();
    const keep = this.pendingCode;
    if (keep) (q("#lcode") as HTMLInputElement).value = keep;
    el.querySelectorAll("[data-m]").forEach((b) => ((b as HTMLElement).onclick = () => { this.pendingCode = typed(); this.lobbyMode = (b as HTMLElement).dataset.m as Mode; this.renderLobby(); }));
    q("#lq")!.onclick = () => void this.attempt(() => this.mp.quickJoin({ maxPlayers: MAXP, name: MODE_INFO[this.lobbyMode].name }), this.lobbyMode, false);
    q("#lc")!.onclick = () => void this.attempt(() => this.mp.create({ maxPlayers: MAXP, name: MODE_INFO[this.lobbyMode].name }), this.lobbyMode, false);
    q("#lp")!.onclick = () => void this.attempt(() => this.mp.create({ maxPlayers: MAXP, name: MODE_INFO[this.lobbyMode].name, code: true }), this.lobbyMode, false);
    q("#lj")!.onclick = () => {
      const c = typed();
      if (!c) { this.lobbyMsg = "Type the room code first."; this.pendingCode = ""; this.renderLobby(); return; }
      this.pendingCode = c;
      void this.attempt(() => this.mp.quickJoin({ maxPlayers: MAXP, code: c, create: false }), null, true);
    };
    q("#lr")!.onclick = () => { this.pendingCode = typed(); void this.refreshRooms(); };
    q("#lb")!.onclick = () => { this.pendingCode = ""; this.closeLobby(); };
    el.querySelectorAll("[data-r]").forEach((b) => ((b as HTMLElement).onclick = () => {
      const row = rooms[Number((b as HTMLElement).dataset.r)];
      if (row) void this.attempt(() => this.mp.join(row.id), modeFromName(row.name), false);
    }));
  }
  private pendingCode = "";

  private async attempt(fn: () => Promise<any>, mode: Mode | null, byCode: boolean) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (this.busy) return;
    this.busy = true;
    this.lobbyMsg = ""; this.setLobbyNote("Connecting...");
    try {
      const s = await fn();
      this.joined(s, mode);
    } catch (e: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      const c = e?.code;
      if (byCode && (c === "code_not_found" || c === "code_required")) { this.lobbyMsg = "No squad has that code. Check it and try again."; this.renderLobby(); }
      else if (c === "conflict") { this.lobbyMsg = "That room just filled up. Try another one."; this.renderLobby(); void this.refreshRooms(); }
      else { this.unreachable = true; this.pendingCode = ""; this.closeLobby(); } // no room service: back to the solo game, quietly
    } finally { this.busy = false; }
  }

  private setLobbyNote(t: string) {
    const m = this.g.ui.q("#lmsg");
    if (m) { m.textContent = t; m.classList.remove("bad"); }
  }

  private joined(s: any, mode: Mode | null) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const g = this.g;
    this.myId = String(s?.playerId ?? s?.player?.id ?? "me");
    this.code = (s?.code ?? s?.room?.code ?? null) || null;
    const fromName = modeFromName(s?.room?.name);
    const m = mode ?? fromName;
    if (m) { this.mode = m; this.modeKnown = true; } else this.modeKnown = false;
    this.inRoom = true; this.dropIn = false;
    this.peers.clear(); this.resetRun();
    this.pendingCode = "";
    g.ui.q("#lobby").classList.remove("on");
    this.tesana.track("online_room_joined", { mode: this.mode, privateRoom: !!this.code });
    this.showRoom();
    this.sendSt();
  }

  // ---------------------------------------------------------------- room screen
  showRoom() {
    this.memo.delete("room");
    this.renderRoom();
  }

  private anyRunning(): boolean {
    for (const p of this.peers.values()) if (p.run) return true;
    return false;
  }

  private renderRoom() {
    const g = this.g;
    const el = g.ui.q("#room");
    if (!this.inRoom || g.phase !== "title" || this.dropIn) { el.classList.remove("on"); return; }
    const ids = [this.myId, ...this.peers.keys()].sort();
    const row = (id: string, name: string, state: string, me: boolean) =>
      `<div class="p"><span class="sw" style="background:${CSS_COLORS[ids.indexOf(id) % 4]}"></span><span>${esc(name)}${me ? " (you)" : ""}</span><span class="st">${state}</span></div>`;
    let rows = row(this.myId, this.peerName(this.myId), "ready", true);
    for (const p of this.peers.values()) rows += row(p.id, this.peerName(p.id), p.run ? "in town" : "in the lobby", false);
    const busy = this.anyRunning();
    const note = busy ? "A town is already underway. Hang tight: you drop into the next one."
      : this.peers.size === 0 ? "Waiting for others to join. You can start without them."
        : `${this.count} aliens ready. Anyone can start the next town.`;
    const html = `<div class="card"><h2>${esc(this.modeLabel)}</h2><h1>${this.code ? `Room code ${esc(this.code)}` : "Public room"}</h1>
      <div class="detail">${this.modeKnown ? esc(MODE_INFO[this.mode].blurb) : "Looking up the mission..."}</div>
      <div class="plist">${rows}</div>
      <div class="detail">${note}</div>
      <div class="row"><button class="btn" id="rs" ${busy ? "disabled" : ""}>Start New Town</button><button class="btn alt" id="rl">Leave Room</button></div>
      <div class="shelf">${this.code ? "Share the code so friends can use Join with code." : "Anyone can find this room in the open rooms list."}</div></div>`;
    if (this.memo.get("room") !== html) {
      this.memo.set("room", html);
      el.innerHTML = html;
      (el.querySelector("#rs") as HTMLElement).onclick = () => this.start();
      (el.querySelector("#rl") as HTMLElement).onclick = () => this.leave();
    }
    el.classList.add("on");
  }

  start() {
    if (!this.inRoom || this.anyRunning() || this.g.phase !== "title") return;
    const seed = randomSeed();
    this.beginTown(seed);
    for (const ms of [0, 500, 1500]) window.setTimeout(() => { if (this.inRoom && this.g.rid === seed) this.send({ kind: "go", seed }); }, ms);
    this.g.begin();
  }

  private beginTown(seed: number) {
    this.dropIn = true;
    this.g.ui.q("#room").classList.remove("on");
    this.g.newRun(seed);
  }

  private onGo(seed: number) {
    const g = this.g;
    if (!this.inRoom || !num(seed) || seed <= 0) return;
    if (g.phase === "playing") {
      // two players pressed Start together: the lower seed wins, so everyone lands in the same town
      if (!g.ending && g.time < 6 && seed < g.rid) { this.beginTown(seed); g.begin(); }
      return;
    }
    if (g.rid === seed && this.dropIn) return;
    this.beginTown(seed);
  }

  leave() {
    try { this.mp.leave(); } catch { /* already gone */ }
    this.exitRoom();
    this.g.showTitle();
  }

  private exitRoom() {
    this.inRoom = false; this.dropIn = false; this.code = null;
    this.peers.clear(); this.resetRun();
    for (const gh of this.ghosts.values()) this.g.scene.remove(gh.group);
    this.ghosts.clear();
    this.g.ui.q("#room").classList.remove("on");
    this.g.ui.setSquad("", []);
    this.g.ui.setSpec("");
    this.g.ui.setGhostTags([]);
    this.g.ui.setPings([]);
    this.clearRemoteHunters();
  }

  // ---------------------------------------------------------------- run hooks (called by the game)
  /** a new town is on screen */
  resetRun() {
    this.status = S_PLAY; this.carrier = null; this.gctr = 0; this.specId = null; this.specSkipped = false;
    this.bubble2.visible = false;
    this.clearPings();
    this.clearRemoteHunters();
    this.hintShown.clear();
    for (const gh of this.ghosts.values()) { gh.clear(); gh.group.visible = false; }
    for (const p of this.peers.values()) { p.hrid = -1; p.s = S_PLAY; }
  }

  /** newRun() finished: show the room (or the drop-in briefing) */
  onNewTown() {
    this.renderRoom();
  }

  onBegin() {
    this.g.ui.setHintExtra(this.inRoom);
    this.status = S_PLAY; this.stT = 1;
    this.sendSt();
    this.tesana.track("online_run_started", { mode: this.mode, players: this.count });
  }

  onFinish(kind: "extracted" | "dead" | "aborted", remote: boolean) {
    if (!this.inRoom) return;
    const g = this.g;
    this.status = kind === "extracted" ? S_OUT : kind === "dead" ? S_CAUGHT : S_BAILED;
    if (kind === "dead" && g.carrying) { this.gctr++; this.send({ kind: "drop", rid: g.rid, g: this.gctr, x: r2(g.px), z: r2(g.pz) }); }
    this.specId = null; this.specSkipped = false;
    if (!remote) for (const ms of [0, 400, 1200]) window.setTimeout(() => { if (this.inRoom) { this.send({ kind: "end", rid: g.rid, s: this.status }); if (!ms) this.sendSt(); } }, ms);
  }

  sendGrab() {
    this.gctr++; this.carrier = null;
    this.send({ kind: "grab", rid: this.g.rid, g: this.gctr });
  }

  sendCall(sites: { x: number; z: number }[], kinds: string[]) {
    this.send({ kind: "call", rid: this.g.rid, kinds, sites: sites.map((s) => ({ x: r2(s.x), z: r2(s.z) })) });
    this.sendSt();
  }

  /** every other alien currently walking the town (neighbors notice them just like they notice you) */
  aliens(): { id: string; x: number; z: number; yaw: number; fl: boolean }[] {
    const out: { id: string; x: number; z: number; yaw: number; fl: boolean }[] = [];
    if (!this.inRoom || this.g.phase !== "playing") return out;
    for (const [id, gh] of this.ghosts) if (gh.group.visible && gh.cur) out.push({ id, x: gh.cur.x, z: gh.cur.z, yaw: gh.cur.yaw, fl: gh.cur.fl });
    return out;
  }

  // ---------------------------------------------------------------- shared hunters
  /** which player's game runs hunter number idx: the four are dealt out round-robin among the aliens still in play */
  ownsHunter(idx: number): boolean {
    if (!this.inRoom) return true;
    const ids: string[] = [];
    if (this.status === S_PLAY) ids.push(this.myId);
    for (const p of this.peers.values()) if (p.run && p.rid === this.g.rid && p.s === S_PLAY) ids.push(p.id);
    if (!ids.length) return true;
    ids.sort();
    return ids[idx % ids.length] === this.myId;
  }

  /** this game's own hunters, collected each frame and sent to the squad ten times a second */
  noteHunter(h: Hunter) {
    if (!this.inRoom || h.idx < 0) return;
    this.myHunters.push({ idx: h.idx, x: r2(h.x), z: r2(h.z), yaw: r2(h.yaw), y: r2(h.y), sp: r2(h.speed), fl: (h.isSearching ? 1 : 0) | (h.isTelegraphing ? 2 : 0) });
  }
  queueHunterEvent(idx: number, ev: string) { if (this.inRoom && idx >= 0) this.hunterEv.push([idx, ev]); }

  /** a hunter caught a squad-mate: tell them */
  snag(id: string) {
    const now = Date.now();
    if (now - (this.snagAt.get(id) ?? 0) < 2500) return;
    this.snagAt.set(id, now);
    for (const ms of [0, 350]) window.setTimeout(() => this.send({ kind: "snag", rid: this.g.rid, to: id }), ms);
  }

  remoteHunters(): Hunter[] { return [...this.rh.values()].map((r) => r.h); }

  private clearRemoteHunters() {
    for (const r of this.rh.values()) this.g.scene.remove(r.h.group, r.h.aura);
    this.rh.clear();
    this.myHunters = []; this.hunterEv = [];
  }

  private onHunters(id: string, d: Record<string, unknown>) {
    const g = this.g;
    if (d.rid !== g.rid || !Array.isArray(d.h) || g.phase !== "playing") return;
    const now = Date.now();
    for (const e of d.h as unknown[]) {
      if (!Array.isArray(e) || e.length < 7 || !e.every(num)) continue;
      const [idx, x, z, yaw, y, sp, fl] = e as number[];
      if (idx < 0 || idx > 3 || g.hunters.some((q) => q.idx === idx)) continue;
      let r = this.rh.get(idx);
      if (!r) {
        const kind: HunterKind = g.hunterKinds[idx] ?? "tracker";
        const h = new Hunter(x, z, 0, kind);
        h.idx = idx;
        g.scene.add(h.group, h.aura);
        r = { h, owner: id, x, z, yaw, y, sp, search: false, tele: false, seen: now };
        this.rh.set(idx, r);
        if (kind !== "tracker" && !this.hintShown.has(kind)) {
          this.hintShown.add(kind);
          window.setTimeout(() => { if (g.phase === "playing" && !g.ending) g.ui.radio(HUNTER_HINTS[kind], 4500, "Instinct", true); }, 2500);
        }
      }
      r.owner = id; r.x = x; r.z = z; r.yaw = yaw; r.y = y; r.sp = sp; r.search = (fl & 1) !== 0; r.tele = (fl & 2) !== 0; r.seen = now;
    }
    if (Array.isArray(d.ev)) {
      for (const e of d.ev as unknown[]) {
        if (!Array.isArray(e) || !num(e[0]) || typeof e[1] !== "string") continue;
        const r = this.rh.get(e[0]);
        if (!r) continue;
        const dist = Math.hypot(r.h.x - g.px, r.h.z - g.pz);
        if (e[1] === "shriek") g.sound?.screech(clamp(1.1 - dist / 80, 0.1, 1));
        else if (e[1] === "lunge") g.sound?.whoosh(clamp(1.2 - dist / 15, 0.15, 1));
        else if (e[1] === "climb") g.sound?.thud(clamp(1.1 - dist / 40, 0.1, 1));
      }
    }
  }

  private updateRemoteHunters(dt: number) {
    const g = this.g;
    const now = Date.now();
    const on = g.bioT > 0 && g.phase !== "title";
    for (const [idx, r] of [...this.rh]) {
      if (now - r.seen > 3500 || g.phase !== "playing") { g.scene.remove(r.h.group, r.h.aura); this.rh.delete(idx); continue; }
      r.h.puppet(dt, g.t, r.x, r.z, r.yaw, r.y, r.sp, r.search, r.tele);
      r.h.aura.visible = on;
      if (on) r.h.aura.position.set(r.h.x, 1.7, r.h.z);
    }
  }

  /** a squad-mate left: the lowest-numbered player still here takes over their hunters */
  private adoptHunters(goneId: string) {
    const ids = [this.myId, ...this.peers.keys()].filter((i) => i !== goneId).sort();
    if (ids[0] !== this.myId) return;
    for (const [idx, r] of [...this.rh]) {
      if (r.owner !== goneId) continue;
      this.g.scene.remove(r.h.group, r.h.aura);
      this.rh.delete(idx);
      this.g.adoptHunter(idx, r.h.kind, r.x, r.z);
    }
  }

  sendTarget(kind: string, spot: { x: number; z: number } | null) {
    this.send({ kind: "tg", rid: this.g.rid, s: kind, ...(spot ? { x: r2(spot.x), z: r2(spot.z) } : {}) });
  }

  /** a rival or teammate is carrying the target and is within reach */
  carrierNear(): { id: string; name: string } | null {
    if (!this.carrier) return null;
    const c = this.ghosts.get(this.carrier)?.cur;
    if (!c) return null;
    return Math.hypot(c.x - this.g.px, c.z - this.g.pz) <= 3.6 ? { id: this.carrier, name: this.peerName(this.carrier) } : null;
  }

  /** a player's name; two aliens with the same callsign get an A / B so they can be told apart */
  peerName(id: string | null): string {
    if (!id) return "Another alien";
    const nameOf = (i: string) => (i === this.myId ? this.myName : this.peers.get(i)?.name ?? "Alien");
    const name = nameOf(id);
    const same = [this.myId, ...this.peers.keys()].filter((i) => nameOf(i) === name).sort();
    return same.length < 2 ? name : `${name} ${String.fromCharCode(65 + Math.max(0, same.indexOf(id)))}`;
  }

  // ---------------------------------------------------------------- incoming
  private onStatus(s: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const st = typeof s === "string" ? s : String(s?.status ?? s?.t ?? "");
    if (!this.inRoom) return;
    if (st === "reconnecting") { if (this.g.phase === "playing") this.g.ui.radio("Signal wobbling. Reconnecting to the squad...", 3000, "Squad", true); }
    else if (st === "reconnected") {
      for (const gh of this.ghosts.values()) gh.clear(); // the room's history is gone: take the next update as the truth
      this.sendSt();
    } else if (st === "disconnected") this.lostConnection();
  }

  private lostConnection() {
    const g = this.g;
    const wasRun = g.phase === "playing";
    this.releaseRemote();
    try { this.mp.leave(); } catch { /* ignore */ }
    this.exitRoom();
    if (wasRun) g.ui.radio("Lost the squad's signal. You're on your own now, Operative.", 5000, "Squad", true);
    else g.showTitle();
  }

  private ensurePeer(id: string): Peer {
    let p = this.peers.get(id);
    if (!p) { p = { id, name: "Alien", run: false, rid: 0, hrid: -1, s: S_PLAY, car: false, age: 0 }; this.peers.set(id, p); }
    return p;
  }

  private onMsg(m: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!this.inRoom || !m) return;
    if (m.t === "hello" || m.t === "join") { this.sendSt(); this.renderRoom(); return; }
    if (m.t === "leave") { this.peerGone(String(m.playerId ?? "")); return; }
    if (m.t !== "msg" || !m.data || typeof m.data !== "object") return;
    const id = String(m.from ?? "");
    if (!id || id === this.myId) return;
    const d = m.data as Record<string, unknown>;
    const g = this.g;
    switch (d.kind) {
      case "st": {
        const p = this.ensurePeer(id);
        p.name = cleanName(d.name);
        if (d.mode === "together" || d.mode === "rival") { if (!this.modeKnown) { this.mode = d.mode; this.modeKnown = true; } }
        p.run = d.run === true; p.car = d.car === true; p.age = num(d.age) ? d.age : 0;
        const rid = num(d.rid) ? d.rid : 0;
        p.rid = rid;
        this.applyStatus(p, rid, num(d.s) ? d.s : 0);
        // a Start message the relay lost: a squad-mate began a moments-old town we are not in
        if (p.run && p.age < 20 && g.phase === "title" && g.rid !== rid && rid > 0 && !this.dropIn) this.onGo(rid);
        // a grab we missed
        const gn = num(d.g) ? d.g : 0;
        if (rid === g.rid && p.car && gn > this.gctr) this.remoteGrab(id, gn);
        else if (rid === g.rid && !p.car && this.carrier === id && gn >= this.gctr) this.releaseRemote();
        this.renderRoom();
        break;
      }
      case "go": if (num(d.seed)) this.onGo(d.seed); break;
      case "pose": {
        if (d.rid !== g.rid) break;
        const p = this.ensurePeer(id);
        p.run = true; p.rid = g.rid;
        let gh = this.ghosts.get(id);
        if (!gh) { gh = new Ghost(g.tex.glow, this.coneGeo); this.ghosts.set(id, gh); g.scene.add(gh.group); }
        gh.ingest(d, Date.now());
        break;
      }
      case "end": if (d.rid === g.rid && num(d.s)) this.applyStatus(this.ensurePeer(id), g.rid, d.s); break;
      case "grab": {
        if (d.rid !== g.rid || !num(d.g)) break;
        const holder = g.carrying ? this.myId : this.carrier;
        if (d.g > this.gctr || (d.g === this.gctr && holder !== null && id < holder)) this.remoteGrab(id, d.g);
        break;
      }
      case "drop": {
        if (d.rid !== g.rid || !num(d.g) || d.g <= this.gctr) break;
        this.gctr = d.g;
        if (this.carrier === id) this.releaseRemote(num(d.x) ? d.x : undefined, num(d.z) ? d.z : undefined);
        break;
      }
      case "ping": {
        if (d.rid !== g.rid || !num(d.x) || !num(d.z) || g.phase !== "playing") break;
        const now = Date.now();
        if (now - (this.lastPingIn.get(id) ?? 0) < 400) break;
        this.lastPingIn.set(id, now);
        this.addPing(id, d.x, d.z);
        g.sound?.ping();
        break;
      }
      case "shout": {
        if (d.rid !== g.rid || !num(d.i) || g.phase !== "playing") break;
        const line = SHOUT_LINES[Math.floor(d.i) % SHOUT_LINES.length];
        if (!line) break;
        g.ui.radio(`"${line}"`, 4200, this.peerName(id));
        g.sound?.ping();
        const gh = this.ghosts.get(id);
        if (gh) g.speakAt(() => ({ x: gh.cur?.x ?? 0, y: (gh.cur?.py ?? 0) + 2.6, z: gh.cur?.z ?? 0 }), [line], 0);
        break;
      }
      case "hu": this.onHunters(id, d); break;
      case "snag": {
        if (d.rid === g.rid && d.to === this.myId && g.phase === "playing" && !g.ending) g.finish("dead", "A hunter caught your scent");
        break;
      }
      case "tg": {
        if (d.rid !== g.rid || g.phase !== "playing") break;
        if (d.s === "hide" && num(d.x) && num(d.z)) g.remoteTargetScare("hide", d.x, d.z);
        else if (d.s === "flee" || d.s === "hide") g.remoteTargetScare("flee");
        break;
      }
      case "call": {
        if (d.rid !== g.rid || !Array.isArray(d.sites)) break;
        const sites = (d.sites as unknown[]).filter((s): s is { x: number; z: number } => !!s && num((s as { x: unknown }).x) && num((s as { z: unknown }).z)).slice(0, 2);
        const kinds = Array.isArray(d.kinds) ? (d.kinds as unknown[]).filter((k): k is HunterKind => k === "tracker" || k === "sprinter" || k === "creeper" || k === "climber") : [];
        if (sites.length) g.remoteCall(sites, this.peerName(this.ensurePeer(id).id), id < this.myId, kinds);
        break;
      }
    }
  }

  private peerGone(id: string) {
    const p = this.peers.get(id);
    if (!p) return;
    if (this.carrier === id) {
      const c = this.ghosts.get(id)?.cur;
      this.releaseRemote(c?.x, c?.z);
    }
    const gh = this.ghosts.get(id);
    if (gh) { this.g.scene.remove(gh.group); this.ghosts.delete(id); }
    this.adoptHunters(id);
    this.peers.delete(id);
    if (this.g.phase === "playing" && !this.g.ending) this.g.ui.radio(`${this.peerName(p.id)} left the mission.`, 3000, "Squad", true);
    this.renderRoom();
  }

  private applyStatus(p: Peer, rid: number, s: number) {
    if (s === p.s && rid === p.hrid) return;
    p.s = s; p.hrid = rid;
    const g = this.g;
    if (rid !== g.rid || s === S_PLAY) return;
    if (this.carrier === p.id && s !== S_OUT) {
      const c = this.ghosts.get(p.id)?.cur;
      this.releaseRemote(c?.x, c?.z);
    }
    const ghost = this.ghosts.get(p.id);
    if (ghost) ghost.group.visible = false;
    if (s === S_CAUGHT) { if (!g.ending) g.ui.radio(`${this.peerName(p.id)} got sniffed out by a hunter.`, 3800, "Squad", true); }
    else if (s === S_BAILED) { if (!g.ending) g.ui.radio(`${this.peerName(p.id)} bailed out of the mission.`, 3500, "Squad", true); }
    else if (s === S_OUT) {
      if (this.mode === "together") g.onTeamWin(this.peerName(p.id)); else g.onBeaten(this.peerName(p.id));
    }
  }

  private remoteGrab(id: string, n: number) {
    const g = this.g;
    this.gctr = n;
    const who = this.peerName(id);
    const t = g.target;
    if (g.carrying) {
      g.loseTarget();
      g.ui.banner(this.mode === "rival" ? `${who.toUpperCase()} STOLE ${t.name.toUpperCase()}!` : `${who.toUpperCase()} TOOK ${t.name.toUpperCase()}`, 2600);
    } else if (this.carrier && this.carrier !== id) {
      g.ui.radio(`${who} snatched ${t.name} from ${this.peerName(this.carrier)}!`, 3500, "Squad", true);
    } else g.ui.radio(`${who} grabbed ${t.name}! ${this.mode === "together" ? "Stay close and cover them." : "Take them back!"}`, 4000, "Squad", this.mode === "rival");
    this.carrier = id;
    t.state = "grabbed";
    t.group.visible = true;
  }

  private releaseRemote(x?: number, z?: number) {
    const t = this.g.target;
    const c = this.carrier ? this.ghosts.get(this.carrier)?.cur : null;
    this.carrier = null;
    this.bubble2.visible = false;
    if (!this.g.carrying && t.state === "grabbed") {
      t.release(x ?? c?.x ?? t.x, z ?? c?.z ?? t.z);
      if (this.g.phase === "playing") this.g.ui.radio(`${t.name} got loose! Grab them!`, 3500, "Squad");
    }
  }

  // ---------------------------------------------------------------- spectating
  private livePeers(): Peer[] {
    const out: Peer[] = [];
    for (const p of this.peers.values()) if (p.run && p.rid === this.g.rid && p.s === S_PLAY) out.push(p);
    return out;
  }

  /** after being caught or bailing out, follow a squad-mate until the run is over */
  get spectating(): boolean {
    const e = this.g.ending;
    return this.inRoom && !!e && (e.kind === "dead" || e.kind === "aborted") && !this.specSkipped && this.livePeers().length > 0;
  }

  skipSpectate() { this.specSkipped = true; }

  handleKey(code: string): boolean {
    if (!this.spectating) return false;
    if (code === "Enter") { this.specSkipped = true; return true; }
    if (code === "Tab" || code === "Space") {
      const live = this.livePeers().map((p) => p.id);
      if (live.length) this.specId = live[(Math.max(0, live.indexOf(this.specId ?? "")) + 1) % live.length];
      return true;
    }
    return false;
  }

  /** the flashlight state of whoever we are watching, so the town is lit through their eyes */
  get specFlash(): boolean {
    const c = this.specId ? this.ghosts.get(this.specId)?.cur : null;
    return !!c && c.fl;
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number) {
    const g = this.g;
    if (!this.inRoom) return;
    this.stT -= dt;
    if (this.stT <= 0) { this.stT = 1; this.sendSt(); }
    if (g.phase === "playing" && !g.ending) {
      this.poseT -= dt;
      if (this.poseT <= 0) { this.poseT = 0.1; this.sendPose(); }
    }
    this.huT -= dt;
    if (this.huT <= 0) {
      this.huT = 0.1;
      if (g.phase === "playing" && this.myHunters.length) this.send({ kind: "hu", rid: g.rid, h: this.myHunters.map((q) => [q.idx, q.x, q.z, q.yaw, q.y, q.sp, q.fl]), ...(this.hunterEv.length ? { ev: this.hunterEv } : {}) });
      if (this.huT === 0.1) this.hunterEv = [];
    }
    this.myHunters = [];
    this.updateRemoteHunters(dt);
    const now = Date.now();
    const ids = [this.myId, ...this.peers.keys()].sort();
    const tags: { x: number; y: number; z: number; text: string; color: string }[] = [];
    const spec = this.spectating;
    if (spec) {
      const live = this.livePeers().filter((p) => this.ghosts.get(p.id)?.cur);
      if (!this.specId || !live.some((p) => p.id === this.specId)) this.specId = live[0]?.id ?? null;
    }
    for (const [id, gh] of this.ghosts) {
      gh.step(now, dt);
      const p = this.peers.get(id);
      const idx = ids.indexOf(id) % 4;
      gh.setColor(idx);
      const show = g.phase === "playing" && !!p && p.run && p.rid === g.rid && p.s === S_PLAY && !!gh.cur && !(spec && this.specId === id);
      gh.group.visible = show;
      if (show && gh.cur) tags.push({ x: gh.cur.x, y: gh.cur.py + 2.35, z: gh.cur.z, text: this.peerName(id), color: CSS_COLORS[idx] });
    }
    this.g.ui.setGhostTags(this.projectTags(tags));
    // a squad-mate carrying the target
    (this.bubble2.material as THREE.ShaderMaterial).uniforms.uTime.value = g.t;
    const c = this.carrier ? this.ghosts.get(this.carrier)?.cur : null;
    if (c && !g.carrying && g.phase === "playing") {
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
      const bx = c.x + rx * 1.35 + fx * 2.4, bz = c.z + rz * 1.35 + fz * 2.4;
      const by = 1.2 + c.py + Math.sin(g.t * 2.1) * 0.1;
      g.target.x = bx; g.target.z = bz;
      g.target.updateGrabbed(g.t, bx, by, bz, c.yaw);
      this.bubble2.position.set(bx, by, bz);
      this.bubble2.scale.setScalar(0.8 + Math.sin(g.t * 3) * 0.03);
      this.bubble2.visible = true;
    } else this.bubble2.visible = false;
    // watching through a squad-mate's eyes
    if (spec && this.specId) {
      const s = this.ghosts.get(this.specId)?.cur;
      if (s) {
        g.camera.position.set(s.x, 1.7 + s.py, s.z);
        g.camera.rotation.set(s.pitch, s.yaw, 0, "YXZ");
      }
      this.g.ui.setPrompt("");
      this.g.ui.setSpec(`Watching ${esc(this.peerName(this.specId))} &middot; [Tab] next alien &middot; [Enter] results`);
    } else this.g.ui.setSpec(spec ? "Waiting for a squad-mate to move..." : "");
    this.updatePings(dt);
    this.updateSquad(ids);
  }

  // ---------------------------------------------------------------- squad pings and shouts
  /** drop a marker where you are looking; the whole squad sees it for a few seconds */
  ping() {
    const g = this.g;
    if (!this.inRoom || g.phase !== "playing" || g.ending) return;
    const now = Date.now();
    if (now < this.pingCd) return;
    this.pingCd = now + 1200;
    const cp = Math.cos(g.pitch), dx = -Math.sin(g.yaw) * cp, dy = Math.sin(g.pitch), dz = -Math.cos(g.yaw) * cp;
    const camY = 1.7 + g.py;
    const t = dy < -0.03 ? Math.min(120, -camY / dy) : 60;
    const x = clamp(g.px + dx * t, -230, 230), z = clamp(g.pz + dz * t, -160, 160);
    this.addPing(this.myId, x, z);
    g.sound?.ping();
    this.send({ kind: "ping", rid: g.rid, x: r2(x), z: r2(z) });
  }

  /** shout a random silly line; everyone hears it on the radio and sees it above your alien */
  shout() {
    const g = this.g;
    if (!this.inRoom || g.phase !== "playing" || g.ending) return;
    const now = Date.now();
    if (now < this.shoutCd) return;
    this.shoutCd = now + 3000;
    const i = Math.floor(Math.random() * SHOUT_LINES.length);
    g.ui.radio(`"${SHOUT_LINES[i]}"`, 4200, "You");
    g.sound?.ping();
    this.send({ kind: "shout", rid: g.rid, i });
  }

  private addPing(id: string, x: number, z: number) {
    const old = this.pings.get(id);
    if (old) { this.g.scene.remove(old.group); old.mats.forEach((m) => m.dispose()); }
    const ids = [this.myId, ...this.peers.keys()].sort();
    const color = COLORS[Math.max(0, ids.indexOf(id)) % 4];
    const mk = (o: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const m1 = mk(0.35), m2 = mk(0.8);
    const group = new THREE.Group();
    const col = new THREE.Mesh(this.pingGeo, m1), ring = new THREE.Mesh(this.ringGeo, m2);
    col.frustumCulled = false; ring.position.y = 0.06;
    group.add(col, ring);
    group.position.set(x, 0, z);
    this.g.scene.add(group);
    this.pings.set(id, { x, z, t: 0, group, mats: [m1, m2] });
  }

  private clearPings() {
    for (const p of this.pings.values()) { this.g.scene.remove(p.group); p.mats.forEach((m) => m.dispose()); }
    this.pings.clear();
    this.g.ui?.setPings([]);
  }

  private updatePings(dt: number) {
    const g = this.g;
    const w = g.container.clientWidth, h = g.container.clientHeight;
    const v = new THREE.Vector3();
    const ids = [this.myId, ...this.peers.keys()].sort();
    const out: { x: number; y: number; text: string; color: string; fade: number }[] = [];
    for (const [id, p] of [...this.pings]) {
      p.t += dt * (g.paused ? 0 : 1);
      if (p.t > 7) { g.scene.remove(p.group); p.mats.forEach((m) => m.dispose()); this.pings.delete(id); continue; }
      const fade = p.t > 6 ? 7 - p.t : 1;
      p.mats[0].opacity = 0.35 * fade; p.mats[1].opacity = 0.8 * fade;
      p.group.children[1].scale.setScalar(1 + 0.25 * Math.sin(p.t * 7));
      v.set(p.x, 2.2, p.z).project(g.camera);
      let sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
      if (v.z > 1) { sx = w - sx; sy = h * 0.5; }
      const edge = v.z > 1 || sx < 60 || sx > w - 60 || sy < 90 || sy > h - 110;
      sx = clamp(sx, 70, w - 70); sy = clamp(sy, 100, h - 120);
      const d = Math.round(Math.hypot(p.x - g.px, p.z - g.pz));
      const who = id === this.myId ? "Your ping" : this.peerName(id);
      out.push({ x: sx, y: sy, text: `${edge ? (sx < w / 2 ? "&#9668; " : "") : ""}${esc(who)} ${d} m${edge && sx >= w / 2 ? " &#9658;" : ""}`.replace(/&amp;/g, "&"), color: CSS_COLORS[Math.max(0, ids.indexOf(id)) % 4], fade });
    }
    g.ui.setPings(out);
  }

  private projectTags(tags: { x: number; y: number; z: number; text: string; color: string }[]) {
    const g = this.g;
    const w = g.container.clientWidth, h = g.container.clientHeight;
    const v = new THREE.Vector3();
    const out: { x: number; y: number; text: string; color: string }[] = [];
    for (const t of tags) {
      v.set(t.x, t.y, t.z).project(g.camera);
      if (v.z >= 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue;
      out.push({ x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, text: t.text, color: t.color });
    }
    return out;
  }

  private updateSquad(ids: string[]) {
    const g = this.g;
    if (g.phase !== "playing" || this.peers.size === 0) { this.g.ui.setSquad("", []); return; }
    const lines: { color: string; text: string; off: boolean }[] = [];
    const label = (s: number, run: boolean) => (!run ? "dropping in" : s === S_CAUGHT ? "caught" : s === S_BAILED ? "bailed" : s === S_OUT ? "beamed up" : "");
    lines.push({ color: CSS_COLORS[ids.indexOf(this.myId) % 4], text: `${this.peerName(this.myId)} (you)${this.status ? " - " + label(this.status, true) : ""}`, off: this.status !== 0 });
    for (const p of this.peers.values()) {
      const same = p.rid === g.rid;
      const l = label(same ? p.s : 0, p.run && same);
      const carry = this.carrier === p.id ? " - has " + g.target.name : "";
      lines.push({ color: CSS_COLORS[ids.indexOf(p.id) % 4], text: `${this.peerName(p.id)}${l ? " - " + l : ""}${carry}`, off: same && p.s !== 0 });
    }
    this.g.ui.setSquad(this.mode === "together" ? "Squad" : "Rivals", lines);
  }
}

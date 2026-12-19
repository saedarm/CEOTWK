import { LootDef, LOOT, UPGRADES } from "./data";
import { SaveState } from "./save";
import { fmtTime } from "./util";

const CSS = `
:root { --bg: rgba(6,22,14,0.84); --bd: #2f7a52; --tx: #bff5d0; --dim: #6fae88; --hot: #ff5a4a; --warn: #ffb347; }
#hud, #hud * { box-sizing: border-box; }
#hud { position: fixed; inset: 0; pointer-events: none; color: var(--tx); font-family: "Bahnschrift","Arial Narrow","Roboto Condensed","Liberation Sans Narrow","Nimbus Sans Narrow","DejaVu Sans Condensed","Haettenschweiler",Impact,sans-serif; font-stretch: condensed; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; user-select: none; }
#hud .panel { background: var(--bg); border: 1px solid var(--bd); border-left: 4px solid var(--bd); padding: 8px 14px; box-shadow: 0 0 18px rgba(0,0,0,0.6); }
#hud .small { font-size: 12px; color: var(--dim); letter-spacing: 0.14em; }
#hud .big { font-size: 26px; line-height: 1.05; }
#obj { position: absolute; left: 16px; top: 16px; min-width: 290px; max-width: 380px; }
#obj .sub { font-size: 14px; color: var(--dim); margin-top: 3px; }
#obj .status { font-size: 15px; margin-top: 6px; color: #e8ffd0; }
#obj .time { font-size: 13px; margin-top: 5px; color: var(--dim); }
#beamp { position: absolute; right: 16px; top: 16px; min-width: 200px; text-align: right; border-left: 1px solid var(--bd); border-right: 4px solid var(--bd); }
#beamp .big { font-size: 34px; }
#arrow { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); width: 120px; height: 84px; display: none; text-align: center; }
#arrow .tri { position: absolute; left: 50%; top: 0; width: 0; height: 0; margin-left: -20px; border-left: 20px solid transparent; border-right: 20px solid transparent; border-bottom: 44px solid #62ffa0; filter: drop-shadow(0 0 8px #34ff8a); transform-origin: 50% 70%; }
#arrow .d { position: absolute; left: 0; right: 0; top: 54px; font-size: 20px; text-shadow: 0 0 6px #000; }
#radio { position: absolute; right: 16px; top: 140px; width: 330px; display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
#radio .msg { background: var(--bg); border: 1px solid var(--bd); border-right: 4px solid #62ffa0; padding: 8px 12px; font-size: 16px; line-height: 1.2; text-transform: none; letter-spacing: 0.03em; font-weight: 600; transition: opacity 0.6s; box-shadow: 0 0 14px rgba(0,0,0,.6); }
#radio .msg b { display: block; font-size: 11px; letter-spacing: 0.2em; color: var(--dim); text-transform: uppercase; margin-bottom: 2px; }
#radio .msg.bad { border-right-color: var(--hot); }
#radio .msg.fade { opacity: 0; }
#bio { position: absolute; right: 16px; bottom: 16px; width: 250px; border-right: 4px solid var(--bd); border-left: 1px solid var(--bd); }
#bio .bar, #stam .bar { height: 8px; background: rgba(0,0,0,0.5); border: 1px solid var(--bd); margin-top: 6px; }
#bio .fill { height: 100%; width: 100%; background: #62ffa0; }
#bio.active .fill { background: #ff7a3a; } #bio.cool .fill { background: #3a7a5a; }
#bio .state { font-size: 20px; }
#slots { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; gap: 8px; align-items: flex-end; }
#slots .slot { width: 62px; height: 62px; background: var(--bg); border: 1px solid var(--bd); position: relative; text-align: center; font-size: 11px; line-height: 1.1; padding-top: 24px; color: var(--tx); }
#slots .slot .k { position: absolute; left: 4px; top: 2px; font-size: 13px; color: var(--dim); }
#slots .slot .sw { position: absolute; left: 50%; top: 5px; width: 22px; height: 16px; margin-left: -4px; border-radius: 2px; }
#slots .slot.empty { opacity: 0.55; } #slots .slot.locked { opacity: 0.25; }
#slots .pouch { border: 2px solid #ffd35a; margin-left: 18px; box-shadow: 0 0 12px rgba(255,211,90,.35); }
#slots .pouch .k { color: #ffd35a; }
#slots .sep { color: #ffd35a; font-size: 11px; position: absolute; top: -17px; left: 50%; transform: translateX(-50%); white-space: nowrap; }
#stam { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); width: 240px; opacity: 0; transition: opacity .3s; }
#stam .bar { height: 5px; } #stam .fill { height: 100%; background: #bff5d0; }
#cross { position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: rgba(190,255,210,0.8); box-shadow: 0 0 4px #000; }
#tag { position: absolute; left: 50%; top: calc(50% + 24px); transform: translateX(-50%); font-size: 20px; text-shadow: 0 0 6px #000, 0 0 2px #000; white-space: nowrap; }
#prompt { position: absolute; left: 50%; top: calc(50% + 62px); transform: translateX(-50%); font-size: 20px; color: #fff3b0; text-shadow: 0 0 6px #000; white-space: nowrap; }
#hint { position: absolute; left: 16px; bottom: 16px; width: 250px; font-size: 12px; color: var(--dim); line-height: 1.55; transition: opacity 1s; }
#cover { position: absolute; left: 50%; bottom: 112px; transform: translateX(-50%); color: #9dffc0; font-size: 16px; opacity: 0; transition: opacity .2s; text-shadow: 0 0 6px #000; }
#detect { position: absolute; left: 50%; top: 110px; transform: translateX(-50%); width: 260px; text-align: center; opacity: 0; transition: opacity .15s; }
#detect .bar { height: 10px; border: 1px solid #ff6a5a; background: rgba(0,0,0,.5); margin-top: 4px; } #detect .fill { height: 100%; background: #ff3a2a; width: 0; }
#detect .t { color: #ff8a7a; font-size: 16px; text-shadow: 0 0 6px #000; }
#speech div { position: absolute; transform: translate(-50%, -100%); max-width: 230px; background: rgba(236,248,236,0.94); color: #0b1a10; padding: 5px 11px; border-radius: 11px; font-size: 16px; font-weight: 700; text-transform: none; letter-spacing: 0.01em; line-height: 1.15; text-align: center; box-shadow: 0 0 10px rgba(0,0,0,.6); transition: opacity .3s; }
#speech div::after { content: ""; position: absolute; left: 50%; bottom: -6px; margin-left: -6px; border: 6px solid transparent; border-top-color: rgba(236,248,236,0.94); border-bottom: 0; }
#drips { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(120,190,255,0) 30%, rgba(110,180,255,0.4) 100%); opacity: 0; }
#danger { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(150,0,10,0.75) 100%); opacity: 0; }
#alarm { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(255,40,30,0) 30%, rgba(255,30,30,0.55) 100%); opacity: 0; }
#banner { position: absolute; left: 50%; top: 24%; transform: translateX(-50%); font-size: 34px; color: #ff6a5a; text-shadow: 0 0 12px #000, 0 0 3px #000; opacity: 0; transition: opacity .3s; text-align: center; }
#bio-tint { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(255,150,40,0) 40%, rgba(255,120,30,0.14) 100%); opacity: 0; transition: opacity .3s; }
#labels div { position: absolute; transform: translate(-50%, -100%); font-size: 18px; color: #ff6a5a; text-shadow: 0 0 6px #000, 0 0 2px #000; white-space: nowrap; }
.screen { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; pointer-events: auto; background: radial-gradient(ellipse at center, rgba(4,18,12,0.72), rgba(2,8,5,0.95)); }
.screen.on { display: flex; }
.card { width: min(760px, 92vw); max-height: 92vh; overflow: auto; text-align: center; padding: 26px 30px; background: rgba(5,20,13,0.9); border: 1px solid var(--bd); border-top: 4px solid #62ffa0; box-shadow: 0 0 40px rgba(0,0,0,.8), 0 0 40px rgba(60,255,140,.08) inset; }
.card h1 { margin: 0 0 4px; font-size: 44px; line-height: 1; color: #d8ffe4; text-shadow: 0 0 18px rgba(80,255,150,.5); }
.card h2 { margin: 0; font-size: 18px; color: var(--dim); letter-spacing: 0.25em; }
.card .find { font-size: 32px; margin: 22px 0 6px; color: #fff; } .card .find em { color: #ff6a5a; font-style: normal; }
.card .detail { font-size: 17px; color: var(--tx); text-transform: none; font-weight: 600; letter-spacing: .03em; margin-bottom: 18px; }
.card .row { display: flex; gap: 12px; justify-content: center; margin: 16px 0 4px; flex-wrap: wrap; }
.btn { pointer-events: auto; cursor: pointer; font: inherit; font-size: 22px; text-transform: uppercase; letter-spacing: .12em; color: #06140c; background: #62ffa0; border: 0; padding: 12px 26px; box-shadow: 0 0 20px rgba(80,255,150,.4); }
.btn:hover { background: #9dffc8; } .btn.alt { color: var(--tx); background: transparent; border: 1px solid var(--bd); box-shadow: none; } .btn.alt:hover { background: rgba(80,255,150,.12); }
.btn:disabled { opacity: .35; cursor: default; box-shadow: none; }
.keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px 14px; margin: 14px 0 2px; font-size: 13px; color: var(--dim); text-align: left; } .keys b { color: var(--tx); }
.stat { font-size: 20px; margin: 6px 0; } .stat b { color: #fff; }
.shop { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 14px 0; text-align: left; }
.up { border: 1px solid var(--bd); background: rgba(0,0,0,.35); padding: 10px 12px; }
.up .n { font-size: 20px; } .up .ds { font-size: 14px; color: var(--dim); text-transform: none; font-weight: 600; letter-spacing: .02em; margin: 2px 0 6px; }
.up .pips { display: inline-block; letter-spacing: 3px; color: #62ffa0; } .up .btn { font-size: 15px; padding: 6px 14px; margin-left: 8px; }
.shelf { font-size: 15px; color: var(--dim); text-transform: none; letter-spacing: .03em; margin-top: 4px; }
.good { color: #62ffa0 !important; } .bad { color: #ff6a5a !important; }
#pause .card { width: 420px; }
#squad { position: absolute; left: 16px; top: 206px; min-width: 200px; display: none; }
#squad .small { margin-bottom: 4px; }
#squad .p { font-size: 15px; margin: 3px 0; white-space: nowrap; } #squad .p.off { opacity: .5; }
#squad .sw, .plist .sw { display: inline-block; width: 11px; height: 11px; margin-right: 8px; }
#pings div { position: absolute; transform: translate(-50%, -50%); font-size: 16px; text-shadow: 0 0 6px #000, 0 0 2px #000; white-space: nowrap; text-align: center; }
#pings div b { display: block; font-size: 26px; line-height: 0.8; }
#gtags div { position: absolute; transform: translate(-50%, -100%); font-size: 16px; text-shadow: 0 0 6px #000, 0 0 2px #000; white-space: nowrap; }
#spec { position: absolute; left: 50%; bottom: 84px; transform: translateX(-50%); display: none; font-size: 22px; text-align: center; padding: 8px 18px; background: var(--bg); border: 1px solid var(--bd); text-shadow: 0 0 6px #000; }
.btn.sm { font-size: 14px; padding: 5px 12px; margin-left: 10px; }
input.code { font: inherit; font-size: 22px; text-transform: uppercase; letter-spacing: .2em; width: 190px; text-align: center; background: rgba(0,0,0,.5); color: var(--tx); border: 1px solid var(--bd); padding: 10px; outline: none; }
input.code:focus { border-color: #62ffa0; }
.rooms .r { display: flex; justify-content: space-between; align-items: center; border: 1px solid var(--bd); background: rgba(0,0,0,.3); padding: 6px 12px; margin: 6px 0; text-transform: none; font-size: 17px; letter-spacing: .03em; }
.plist { margin: 14px auto; max-width: 420px; }
.plist .p { display: flex; align-items: center; font-size: 22px; margin: 8px 0; border-bottom: 1px solid rgba(47,122,82,.4); padding-bottom: 6px; }
.plist .p .st { margin-left: auto; font-size: 14px; color: var(--dim); }
#lobby .card, #room .card { width: min(640px, 92vw); }
@media (max-width: 900px) { #radio { top: 150px; width: 240px; } .keys { grid-template-columns: repeat(2, 1fr); } .shop { grid-template-columns: 1fr; } }
`;

export interface Briefing { name: string; age: number; town: string; outfit: string; address: string }

export class UI {
  root: HTMLElement;
  q = (s: string) => this.root.querySelector(s) as HTMLElement;
  private radioTimers: number[] = [];
  private labelEl: HTMLElement;

  constructor() {
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    this.root = document.createElement("div");
    this.root.id = "hud";
    this.root.innerHTML = `
      <div id="bio-tint"></div><div id="drips"></div><div id="danger"></div><div id="alarm"></div>
      <div id="labels"></div><div id="speech"></div><div id="gtags"></div><div id="pings"></div>
      <div id="obj" class="panel"><div class="small">Objective</div><div class="big" id="o1"></div><div class="sub" id="o2"></div><div class="status" id="o3"></div><div class="time" id="o4"></div></div>
      <div id="beamp" class="panel"><div class="small">Mothership beam</div><div class="big" id="b1">NO SIGNAL</div><div class="small" id="b2">Press C to call the ship</div></div>
      <div id="arrow"><div class="tri"></div><div class="d" id="ad"></div></div>
      <div id="radio"></div>
      <div id="squad" class="panel"></div><div id="spec"></div>
      <div id="bio" class="panel"><div class="small">Bio-sight [Q]</div><div class="state" id="bs">Ready</div><div class="bar"><div class="fill" id="bf"></div></div></div>
      <div id="slots"></div>
      <div id="stam"><div class="bar"><div class="fill" id="sf"></div></div></div>
      <div id="cross"></div><div id="tag"></div><div id="prompt"></div>
      <div id="cover">In cover</div>
      <div id="detect"><div class="t">Spotlight on you!</div><div class="bar"><div class="fill" id="df"></div></div></div>
      <div id="banner"></div>
      <div id="hint">WASD move &middot; Shift sprint &middot; Space jump &middot; F flashlight<br>Q bio-sight &middot; E grab / take &middot; C call ship &middot; 1-5 to pouch</div>
      <div class="screen" id="title"></div>
      <div class="screen" id="end"></div>
      <div class="screen" id="shop"></div>
      <div class="screen" id="lobby"></div>
      <div class="screen" id="room"></div>
      <div class="screen" id="pause"><div class="card"><h1>Paused</h1><div class="detail">Click to get back to the abduction.</div></div></div>
    `;
    document.body.appendChild(this.root);
    this.labelEl = this.q("#labels");
  }

  // ---------------- screens
  showTitle(b: Briefing, save: SaveState, onBegin: () => void, onShop: () => void, opts: { online?: () => void; tag?: string; leave?: () => void } = {}) {
    const t = this.q("#title");
    t.innerHTML = `<div class="card">
      <h2>${opts.tag ?? "Alien Field Operative, Report In"}</h2>
      <h1>Close Encounters<br>of the Worst Kind</h1>
      <div class="find">Find <em>${b.name}, ${b.age}</em>, somewhere in ${b.town}.</div>
      <div class="detail">Last seen in a ${b.outfit}. Home: ${b.address}.<br>Grab them, call the ship, and walk into the beam. Don't get sniffed out.</div>
      <div class="row"><button class="btn" id="tb">${opts.tag ? "Drop In" : "Begin Abduction"}</button><button class="btn alt" id="ts">Mothership Upgrades (${save.scrap} scrap)</button>${opts.online ? '<button class="btn alt" id="to">Play Online</button>' : ""}${opts.leave ? '<button class="btn alt" id="tl">Leave Room</button>' : ""}</div>
      <div class="keys"><span><b>WASD</b> move</span><span><b>Mouse</b> look</span><span><b>Shift</b> sprint</span><span><b>Space</b> jump</span>
      <span><b>F</b> flashlight</span><span><b>Q</b> bio-sight</span><span><b>E</b> grab / take loot</span><span><b>C</b> call mothership</span>
      <span><b>1-5</b> stash in pouch</span>${opts.tag ? "<span><b>V</b> ping a spot</span><span><b>B</b> squad shout</span>" : "<span><b>R</b> new town</span>"}</div></div>`;
    t.classList.add("on");
    (t.querySelector("#tb") as HTMLElement).onclick = onBegin;
    (t.querySelector("#ts") as HTMLElement).onclick = onShop;
    if (opts.online) (t.querySelector("#to") as HTMLElement).onclick = opts.online;
    if (opts.leave) (t.querySelector("#tl") as HTMLElement).onclick = opts.leave;
  }
  hideTitle() { this.q("#title").classList.remove("on"); }

  showEnd(kind: "extracted" | "dead" | "aborted", d: { time: number; loot: LootDef[]; pouch: LootDef | null; scrap: number; best: number; reason?: string; headline?: string; good?: boolean }, onNew: () => void, onShop: () => void, room = false) {
    const e = this.q("#end");
    const head = d.headline ? `<h1 class="${d.good ? "good" : ""}" ${d.good ? "" : 'style="color:#ffb347"'}>${d.headline}</h1><h2>${d.reason ?? ""}</h2>` : kind === "extracted" ? `<h1 class="good">Extracted</h1><h2>${d.reason ?? "Abduction complete"}</h2>` : kind === "aborted" ? `<h1 style="color:#ffb347">Mission Failed</h1><h2>${d.reason ?? "You bailed out without your target"}</h2>` : `<h1 class="bad">Caught</h1><h2>${d.reason ?? "A hunter found you"}</h2>`;
    const names = (l: LootDef[]) => l.length ? l.map((x) => x.name).join(", ") : "nothing";
    let body = "";
    if (kind === "dead") {
      body = `<div class="stat">Backpack lost: <b>${names(d.loot)}</b></div>
              <div class="stat">Specimen Pouch kept: <b class="good">${d.pouch ? d.pouch.name : "empty"}</b></div>`;
    } else {
      body = `${kind === "extracted" ? `<div class="stat">Time: <b>${fmtTime(d.time)}</b>${d.best > 0 && d.time <= d.best + 0.01 ? ' <span class="good">new best!</span>' : ""}</div>` : ""}
              <div class="stat">Loot delivered: <b>${names([...d.loot, ...(d.pouch ? [d.pouch] : [])])}</b></div>`;
    }
    e.innerHTML = `<div class="card">${head}${body}
      <div class="stat">Stash: <b>${d.scrap} scrap</b></div>
      <div class="row"><button class="btn" id="en">${room ? "Back to Room [R]" : "New Town [R]"}</button><button class="btn alt" id="es">Mothership [U]</button></div></div>`;
    e.classList.add("on");
    (e.querySelector("#en") as HTMLElement).onclick = onNew;
    (e.querySelector("#es") as HTMLElement).onclick = onShop;
  }
  hideEnd() { this.q("#end").classList.remove("on"); }
  get endOn(): boolean { return this.q("#end").classList.contains("on"); }

  showShop(save: SaveState, onBuy: (id: string) => void, onClose: () => void) {
    const s = this.q("#shop");
    const cards = UPGRADES.map((u) => {
      const lv = save.upgrades[u.id] ?? 0;
      const maxed = lv >= u.max;
      const cost = maxed ? 0 : u.costs[lv];
      const can = !maxed && save.scrap >= cost;
      const pips = "&#9632;".repeat(lv) + "&#9633;".repeat(u.max - lv);
      return `<div class="up"><div class="n">${u.name} <span class="pips">${pips}</span></div><div class="ds">${u.desc}</div>
        ${maxed ? '<span class="good">Maxed out</span>' : `<span>${cost} scrap</span><button class="btn" data-u="${u.id}" ${can ? "" : "disabled"}>Buy</button>`}</div>`;
    }).join("");
    const shelf = LOOT.map((l) => `${save.counts[l.id] ?? 0}&times; ${l.name}`).join(" &middot; ");
    s.innerHTML = `<div class="card"><h2>Mothership Upgrade Bay</h2><h1>${save.scrap} Scrap</h1>
      <div class="shelf">Trophy shelf: ${shelf}</div>
      <div class="shop">${cards}</div>
      <div class="stat">Abductions: <b>${save.extractions}</b> &middot; Caught: <b>${save.deaths}</b>${save.bestTime > 0 ? ` &middot; Best time: <b>${fmtTime(save.bestTime)}</b>` : ""}</div>
      <div class="row"><button class="btn" id="sc">Back</button></div></div>`;
    s.classList.add("on");
    s.querySelectorAll("button[data-u]").forEach((b) => ((b as HTMLElement).onclick = () => onBuy((b as HTMLElement).dataset.u!)));
    (s.querySelector("#sc") as HTMLElement).onclick = onClose;
  }
  hideShop() { this.q("#shop").classList.remove("on"); }
  get shopOn(): boolean { return this.q("#shop").classList.contains("on"); }
  setPause(on: boolean) { this.q("#pause").classList.toggle("on", on); }
  get anyScreen(): boolean { return ["#title", "#end", "#shop", "#lobby", "#room"].some((s) => this.q(s).classList.contains("on")); }

  // ---------------- HUD
  setObjective(l1: string, l2: string, status: string, time: string) {
    this.q("#o1").textContent = l1; this.q("#o2").textContent = l2; this.q("#o3").textContent = status; this.q("#o4").textContent = time;
  }
  setBeam(big: string, small: string, arrowDeg: number | null, dist: string) {
    this.q("#b1").textContent = big; this.q("#b2").textContent = small;
    const a = this.q("#arrow");
    if (arrowDeg === null) { a.style.display = "none"; return; }
    a.style.display = "block";
    (a.querySelector(".tri") as HTMLElement).style.transform = `rotate(${arrowDeg}deg)`;
    this.q("#ad").textContent = dist;
  }
  setBio(state: "ready" | "active" | "cool", frac: number, text: string) {
    const b = this.q("#bio");
    b.className = "panel " + (state === "active" ? "active" : state === "cool" ? "cool" : "");
    this.q("#bs").textContent = text;
    this.q("#bf").style.width = `${Math.round(frac * 100)}%`;
    this.q("#bio-tint").style.opacity = state === "active" ? "1" : "0";
  }
  setSlots(pack: (LootDef | null)[], cap: number, pouch: LootDef | null) {
    const el = this.q("#slots");
    let h = "";
    for (let i = 0; i < 5; i++) {
      const it = pack[i];
      const locked = i >= cap;
      h += `<div class="slot ${it ? "" : "empty"} ${locked ? "locked" : ""}"><span class="k">${i + 1}</span>${it ? `<span class="sw" style="background:#${it.color.toString(16).padStart(6, "0")}"></span>${it.name}` : locked ? "locked" : ""}</div>`;
    }
    h += `<div class="slot pouch ${pouch ? "" : "empty"}"><span class="sep">Specimen Pouch</span><span class="k">&#9733;</span>${pouch ? `<span class="sw" style="background:#${pouch.color.toString(16).padStart(6, "0")}"></span>${pouch.name}` : "safe slot"}</div>`;
    el.innerHTML = h;
  }
  setStamina(v: number) {
    const s = this.q("#stam");
    s.style.opacity = v < 0.995 ? "1" : "0";
    this.q("#sf").style.width = `${Math.round(v * 100)}%`;
  }
  setTag(t: string) { this.q("#tag").textContent = t; }
  setPrompt(t: string) { this.q("#prompt").textContent = t; }
  setCover(on: boolean, text = "In cover") { const c = this.q("#cover"); c.style.opacity = on ? "1" : "0"; if (on) c.textContent = text; }
  setDetect(v: number) {
    const d = this.q("#detect");
    d.style.opacity = v > 0.02 ? "1" : "0";
    this.q("#df").style.width = `${Math.round(Math.min(1, v) * 100)}%`;
  }
  makeSpeech(text: string): HTMLElement {
    const el = document.createElement("div");
    el.textContent = text;
    el.style.opacity = "0";
    this.q("#speech").appendChild(el);
    return el;
  }
  clearSpeech() { this.q("#speech").innerHTML = ""; }
  setSquad(title: string, lines: { color: string; text: string; off: boolean }[]) {
    const el = this.q("#squad");
    if (!lines.length) { el.style.display = "none"; return; }
    el.style.display = "block";
    const h = `<div class="small">${title}</div>` + lines.map((l) => `<div class="p ${l.off ? "off" : ""}"><span class="sw" style="background:${l.color}"></span>${l.text.replace(/[&<>]/g, "")}</div>`).join("");
    if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
  }
  setSpec(html: string) { const el = this.q("#spec"); el.style.display = html ? "block" : "none"; if (el.innerHTML !== html) el.innerHTML = html; }
  setGhostTags(tags: { x: number; y: number; text: string; color: string }[]) {
    const box = this.q("#gtags");
    while (box.children.length < tags.length) box.appendChild(document.createElement("div"));
    for (let i = 0; i < box.children.length; i++) {
      const el = box.children[i] as HTMLElement;
      const t = tags[i];
      if (!t) { el.style.display = "none"; continue; }
      el.style.display = "block"; el.style.left = `${t.x}px`; el.style.top = `${t.y}px`; el.style.color = t.color;
      if (el.textContent !== t.text) el.textContent = t.text;
    }
  }
  setPings(pings: { x: number; y: number; text: string; color: string; fade: number }[]) {
    const box = this.q("#pings");
    while (box.children.length < pings.length) box.appendChild(document.createElement("div"));
    for (let i = 0; i < box.children.length; i++) {
      const el = box.children[i] as HTMLElement;
      const t = pings[i];
      if (!t) { el.style.display = "none"; continue; }
      el.style.display = "block"; el.style.left = `${t.x}px`; el.style.top = `${t.y}px`; el.style.color = t.color; el.style.opacity = String(t.fade);
      const h = `<b>&#9670;</b>${t.text}`;
      if (el.innerHTML !== h) el.innerHTML = h;
    }
  }
  setHintExtra(on: boolean) {
    const h = this.q("#hint");
    h.innerHTML = `WASD move &middot; Shift sprint &middot; Space jump &middot; F flashlight<br>Q bio-sight &middot; E grab / take &middot; C call ship &middot; 1-5 to pouch${on ? "<br>V ping &middot; B squad shout" : ""}`;
  }
  setSoak(v: number) { this.q("#drips").style.opacity = String(Math.min(1, Math.max(0, v))); }
  setDanger(v: number) { this.q("#danger").style.opacity = String(Math.min(1, v)); }
  setAlarm(v: number) { this.q("#alarm").style.opacity = String(Math.min(1, v)); }
  setHud(on: boolean) {
    for (const id of ["#obj", "#beamp", "#bio", "#slots", "#hint", "#cross", "#squad", "#gtags", "#pings"]) this.q(id).style.visibility = on ? "visible" : "hidden";
  }
  hideHint() { this.q("#hint").style.opacity = "0"; }
  showHint() { this.q("#hint").style.opacity = "1"; }
  banner(text: string, ms = 2600, color = "#ff6a5a") {
    const b = this.q("#banner");
    b.textContent = text; b.style.opacity = "1"; b.style.color = color;
    window.setTimeout(() => { b.style.opacity = "0"; }, ms);
  }
  radio(text: string, ms: number, from = "Mothership", bad = false) {
    const box = this.q("#radio");
    const m = document.createElement("div");
    m.className = "msg" + (bad ? " bad" : "");
    m.innerHTML = `<b>${from}</b>`;
    m.appendChild(document.createTextNode(text));
    box.appendChild(m);
    while (box.children.length > 4) box.removeChild(box.firstChild!);
    window.setTimeout(() => m.classList.add("fade"), ms);
    window.setTimeout(() => m.remove(), ms + 700);
  }
  clearRadio() { this.q("#radio").innerHTML = ""; }
  setLabel(x: number, y: number, text: string, show: boolean) {
    let el = this.labelEl.firstElementChild as HTMLElement | null;
    if (!el) { el = document.createElement("div"); this.labelEl.appendChild(el); }
    el.style.display = show ? "block" : "none";
    if (show) { el.style.left = `${x}px`; el.style.top = `${y}px`; el.textContent = text; }
  }
}

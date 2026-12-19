import * as THREE from "three";

function mk(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function toTex(c: HTMLCanvasElement, srgb = true, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, light = true) {
  for (let i = 0; i < n; i++) {
    const v = Math.random();
    const g = light ? 180 + v * 75 : 20 + v * 60;
    ctx.fillStyle = `rgba(${g},${g},${g},${a * Math.random()})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

export interface Textures {
  siding: THREE.CanvasTexture;
  roof: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  glow: THREE.CanvasTexture;
  fog: THREE.CanvasTexture;
  streak: THREE.CanvasTexture;
}

export function makeTextures(): Textures {
  // siding: pale grey horizontal boards, tinted later by vertex colour
  let [c, x] = mk(256, 256);
  x.fillStyle = "#d4d4d4";
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    x.fillStyle = "#f2f2f2";
    x.fillRect(0, i * 32, 256, 3);
    x.fillStyle = "#8e8e8e";
    x.fillRect(0, i * 32 + 28, 256, 4);
    x.fillStyle = "#b9b9b9";
    x.fillRect(0, i * 32 + 24, 256, 4);
  }
  speckle(x, 256, 256, 1200, 0.18, false);
  const siding = toTex(c);

  // shingles
  [c, x] = mk(256, 256);
  x.fillStyle = "#777";
  x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const off = (r % 2) * 16;
    for (let k = -1; k < 8; k++) {
      const v = 95 + Math.random() * 70;
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(k * 32 + off + 1, r * 32 + 1, 30, 29);
    }
    x.fillStyle = "rgba(0,0,0,0.5)";
    x.fillRect(0, r * 32 + 30, 256, 2);
  }
  speckle(x, 256, 256, 900, 0.2, false);
  const roof = toTex(c);

  // concrete with expansion joints (tile = 4 m)
  [c, x] = mk(256, 256);
  x.fillStyle = "#a8a8a4";
  x.fillRect(0, 0, 256, 256);
  speckle(x, 256, 256, 3500, 0.35, true);
  speckle(x, 256, 256, 2500, 0.3, false);
  x.fillStyle = "#5e5e5a";
  x.fillRect(0, 0, 256, 3);
  x.fillRect(0, 0, 3, 256);
  x.fillRect(0, 128, 256, 2);
  x.fillRect(128, 0, 2, 256);
  const concrete = toTex(c);

  // asphalt
  [c, x] = mk(256, 256);
  x.fillStyle = "#3a3c3f";
  x.fillRect(0, 0, 256, 256);
  speckle(x, 256, 256, 5000, 0.4, true);
  speckle(x, 256, 256, 3000, 0.5, false);
  const asphalt = toTex(c);

  // wet roughness map: darker = glossier
  [c, x] = mk(256, 256);
  x.fillStyle = "#8a8a8a";
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, pr = 14 + Math.random() * 40;
    const g = x.createRadialGradient(px, py, 0, px, py, pr);
    g.addColorStop(0, "rgba(40,40,40,0.9)");
    g.addColorStop(1, "rgba(40,40,40,0)");
    x.fillStyle = g;
    x.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  speckle(x, 256, 256, 2500, 0.3, true);
  const asphaltRough = toTex(c, false);

  // grass
  [c, x] = mk(256, 256);
  x.fillStyle = "#2c4326";
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const g = 40 + Math.random() * 60;
    x.fillStyle = `rgba(${g * 0.7},${g * 1.3},${g * 0.6},${0.25 + Math.random() * 0.35})`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 1, 2 + Math.random() * 3);
  }
  const grass = toTex(c);

  // wood fence planks
  [c, x] = mk(256, 256);
  x.fillStyle = "#6e5f4d";
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    const v = 80 + Math.random() * 40;
    x.fillStyle = `rgb(${v * 1.15},${v},${v * 0.8})`;
    x.fillRect(i * 16 + 1, 0, 14, 256);
    x.fillStyle = "rgba(0,0,0,0.55)";
    x.fillRect(i * 16, 0, 2, 256);
  }
  speckle(x, 256, 256, 1200, 0.2, false);
  const wood = toTex(c);

  // radial glow
  [c, x] = mk(128, 128);
  const gg = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gg.addColorStop(0, "rgba(255,255,255,1)");
  gg.addColorStop(0.18, "rgba(255,255,255,0.6)");
  gg.addColorStop(0.5, "rgba(255,255,255,0.14)");
  gg.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = gg;
  x.fillRect(0, 0, 128, 128);
  const glow = toTex(c, true, false);

  // fog puffs (tileable-ish)
  [c, x] = mk(256, 256);
  x.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, pr = 20 + Math.random() * 50;
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, pr);
        g.addColorStop(0, "rgba(255,255,255,0.20)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        x.fillStyle = g;
        x.fillRect(px + ox - pr, py + oy - pr, pr * 2, pr * 2);
      }
    }
  }
  const fog = toTex(c);

  // vertical streak (wet-road reflection of a lamp)
  [c, x] = mk(32, 128);
  const sg = x.createLinearGradient(0, 0, 0, 128);
  sg.addColorStop(0, "rgba(255,255,255,0)");
  sg.addColorStop(0.7, "rgba(255,255,255,0.25)");
  sg.addColorStop(1, "rgba(255,255,255,1)");
  x.fillStyle = sg;
  x.fillRect(0, 0, 32, 128);
  const mask = x.createLinearGradient(0, 0, 32, 0);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(0.5, "rgba(0,0,0,0)");
  mask.addColorStop(1, "rgba(0,0,0,1)");
  x.globalCompositeOperation = "destination-out";
  x.fillStyle = mask;
  x.fillRect(0, 0, 32, 128);
  const streak = toTex(c, true, false);

  return { siding, roof, concrete, asphalt, asphaltRough, grass, wood, glow, fog, streak };
}

export function signTexture(text: string): THREE.CanvasTexture {
  const [c, x] = mk(256, 64);
  x.fillStyle = "#0f5a3a";
  x.fillRect(0, 0, 256, 64);
  x.strokeStyle = "#e8f2e8";
  x.lineWidth = 4;
  x.strokeRect(3, 3, 250, 58);
  x.fillStyle = "#f0f6f0";
  x.font = "bold 30px 'Arial Narrow', 'DejaVu Sans Condensed', Arial, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text.toUpperCase(), 128, 34, 236);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

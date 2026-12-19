import { LOOT, UPGRADES } from "./data";

export const SAVE_VERSION = 1;

export interface SaveState {
  saveVersion: number;
  scrap: number;
  counts: Record<string, number>;
  upgrades: Record<string, number>;
  bestTime: number;
  runs: number;
  extractions: number;
  deaths: number;
}

export function newSave(): SaveState {
  const counts: Record<string, number> = {};
  for (const l of LOOT) counts[l.id] = 0;
  const upgrades: Record<string, number> = {};
  for (const u of UPGRADES) upgrades[u.id] = 0;
  return { saveVersion: SAVE_VERSION, scrap: 0, counts, upgrades, bestTime: 0, runs: 0, extractions: 0, deaths: 0 };
}

const isObj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const fits = (d: unknown, v: unknown) =>
  v !== undefined && (d == null || (Array.isArray(d) ? Array.isArray(v) : isObj(d) ? isObj(v) : typeof v === typeof d));

export function fromSave(saved: unknown): SaveState {
  const s = newSave() as unknown as Record<string, unknown>;
  if (!isObj(saved)) return s as unknown as SaveState;
  for (const [k, v] of Object.entries(saved)) {
    const d = s[k];
    if (!has(s, k)) s[k] = v;
    else if (isObj(d) && isObj(v)) {
      for (const [j, w] of Object.entries(v)) if (!has(d, j) || fits(d[j], w)) d[j] = w;
    } else if (fits(d, v)) s[k] = v;
  }
  s.saveVersion = SAVE_VERSION;
  return s as unknown as SaveState;
}

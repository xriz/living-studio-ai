import { defaultFloor, FLOORS, type Design } from "./design.ts";
import { areaBoxes, KINDS, type Area } from "./furniture.ts";
import { faceKey, faceArea, wallsOf, type Scene } from "./scene.ts";

/** Invented guesses for material in euros, so that a first sum appears. Everybody has to enter their own. */
const GUESS: Record<string, number> = {
  wall: 3, accent: 4, skirting: 8, "floor:oak": 60, "floor:walnut": 75, "floor:tile": 35, "floor:slate": 50, "floor:concrete": 40, "floor:carpet": 30,
  "item:sofa": 900, "item:armchair": 400, "item:coffee": 150, "item:tv": 300, "item:shelf": 150, "item:dining": 800, "item:bed2": 700, "item:bed1": 400,
  "item:night": 80, "item:wardrobe": 700, "item:kitchen": 4000, "item:fridge": 600, "item:desk": 350, "item:shoes": 120, "item:tub": 600, "item:shower": 700,
  "item:basin": 350, "item:toilet": 300, "item:plant": 60, "item:pendant": 100, "item:floorlamp": 100, "item:island": 3000, "item:lowboard": 350, "item:fitted": 1800, "item:rug": 250, "floor:herringbone": 85, "floor:bigtile": 45, "item:outdoor": 250,
};
export type Row = { key: string; label: string; amount: number; unit: "m²" | "m" | "Stück"; price: number };

const everywhere = (bottom: number, height: number): Area => ({ left: 0, width: 1e4, bottom, height, color: "" });
/** Net sizes of one room, doors and windows are left out. */
export function sizes(scene: Scene, design: Design, room: string) {
  const keys = wallsOf(scene, room).map((w) => faceKey(w, room));
  const boxes = (areas: (key: string) => Area[]) => areaBoxes(scene, Object.fromEntries(keys.map((k) => [k, areas(k)])));
  const surface = (list: ReturnType<typeof boxes>) => list.reduce((s, b) => s + faceArea(scene, b), 0);
  return {
    wall: surface(boxes(() => [everywhere(0, 1e4)])),
    accent: surface(boxes((k) => design.areas[k] ?? [])),
    skirting: boxes(() => [everywhere(0, 0.07)]).reduce((s, b) => s + b.length, 0),
  };
}

/** Balconies only count if a floor was chosen for them. */
export function costs(scene: Scene, design: Design, prices: Record<string, number> = {}): Row[] {
  const sum: Record<string, Omit<Row, "key" | "price">> = {};
  const add = (key: string, label: string, unit: Row["unit"], amount: number) => {
    (sum[key] ??= { label, unit, amount: 0 }).amount += amount;
  };
  for (const r of scene.rooms) {
    const floor = design.floors[r.id] ?? (r.outdoor ? undefined : defaultFloor(r)), own = scene.zones.filter((z) => z.part === r.id && design.floors[z.id]);
    if (!r.outdoor) {
      const s = sizes(scene, design, r.id);
      add("wall", "Wände streichen", "m²", s.wall);
      add("accent", "Farbige Wandflächen", "m²", s.accent);
      add("skirting", "Fußleisten", "m", s.skirting);
    }
    const lay = (f: string, m2: number) => add(`floor:${f}`, `Boden ${FLOORS[f].label}`, "m²", m2);
    if (floor) lay(floor, r.area - own.reduce((s, z) => s + z.area, 0));
    for (const z of own) lay(design.floors[z.id], z.area);
  }
  for (const i of design.items) add(`item:${i.kind}`, KINDS[i.kind].label, "Stück", 1);
  // Amounts are rounded first, so that amount times price gives the sum shown.
  return Object.entries(sum).map(([key, r]) => ({ ...r, key, amount: Math.round(r.amount * 100) / 100, price: prices[key] ?? GUESS[key] ?? 0 })).filter((r) => r.amount > 0);
}
export const rowSum = (r: Row) => Math.round(r.amount * r.price * 100) / 100;
export const total = (rows: Row[]) => rows.reduce((s, r) => s + rowSum(r), 0);

/** For German Excel: byte order mark, semicolons and decimal commas. */
export function csv(rows: Row[]) {
  const n = (v: number) => v.toFixed(2).replace(".", ",");
  const lines = [["Position", "Menge", "Einheit", "Preis in EUR", "Summe in EUR"], ...rows.map((r) => [r.label, n(r.amount), r.unit, n(r.price), n(rowSum(r))]), ["Gesamt", "", "", "", n(total(rows))]];
  return "﻿" + lines.map((l) => l.join(";")).join("\r\n") + "\r\n";
}

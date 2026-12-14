import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { isStyle, KINDS, type Area, type Item } from "./furniture.ts";
import { newId, send, type Plan } from "./plan.ts";
import { buildScene, type Scene } from "./scene.ts";
import { isWindow, mergeWindows, parseLook, withWindows, type Look, type PlannedWindow } from "./skylight.ts";

export const WALL_COLORS: [string, string][] = [
  ["#f4f2ec", "Weiß"], ["#d9c7a7", "Sand"], ["#b9825f", "Terrakotta"], ["#9aa88f", "Salbei"], ["#6f8796", "Graublau"], ["#3d4a45", "Waldgrün"], ["#8d8a86", "Steingrau"],
];
export const DEFAULT_WALL = WALL_COLORS[0][0];

type Draw = (c: CanvasRenderingContext2D, n: number) => void;
const rand = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const rgb = (c: number[], f: number) => `rgb(${c.map((v) => Math.round(Math.min(255, v * f))).join()})`;

const planks = (base: number[]): Draw => (c, n) => {
  const rows = 12, h = n / rows;
  for (let r = 0; r < rows; r++) for (const i of [0, 1]) {
    const tone = 0.88 + rand(r * 2 + i) * 0.2, x0 = ((r * 0.37) % 1 + i) * n / 2;
    for (const x of [x0, x0 - n]) {
      c.fillStyle = rgb(base, tone);
      c.fillRect(x, r * h, n / 2, h);
      for (let k = 0; k < 14; k++) {
        c.fillStyle = rgb(base, tone * (0.93 + rand(r * 40 + i * 20 + k) * 0.09));
        c.fillRect(x, r * h + rand(r * 91 + k + i * 7) * h, n / 2, 1 + rand(k) * 2);
      }
      c.fillStyle = rgb(base, 0.5);
      c.fillRect(x, r * h, n / 2, 1.5);
      c.fillRect(x, r * h, 1.5, h);
    }
  }
};
const tiles = (base: number[], joint: number[]): Draw => (c, n) => {
  c.fillStyle = rgb(joint, 1);
  c.fillRect(0, 0, n, n);
  for (let i = 0; i < 4; i++) {
    c.fillStyle = rgb(base, 0.96 + rand(i) * 0.07);
    c.fillRect((i % 2) * n / 2 + 2, (i >> 1) * n / 2 + 2, n / 2 - 4, n / 2 - 4);
  }
};
/** Planks of 1 : 4, two plank lengths are one texture. */
const herringbone = (base: number[]): Draw => (c, n) => {
  const w = n / 8, l = n / 2;
  const plank = (x: number, y: number, a: number, b: number, k: number) => {
    for (const dx of [0, -n]) for (const dy of [0, -n]) {
      c.fillStyle = rgb(base, 0.86 + rand(k) * 0.24);
      c.fillRect(x + dx, y + dy, a, b);
      c.strokeStyle = rgb(base, 0.5);
      c.strokeRect(x + dx, y + dy, a, b);
    }
  };
  for (let k = 0; k < 8; k++) {
    plank(k * w, k * w, l, w, k);
    plank(k * w, (k * w + w) % n, w, l, k + 8);
  }
};
/** Tiles of 1 : 2, every second row moved by half a tile. */
const halfBond = (base: number[], joint: number[]): Draw => (c, n) => {
  c.fillStyle = rgb(joint, 1);
  c.fillRect(0, 0, n, n);
  for (let r = 0; r < 4; r++) for (let i = -1; i < 2; i++) {
    c.fillStyle = rgb(base, 0.96 + rand(r * 2 + (i + 2) % 2) * 0.07);
    c.fillRect((i + (r % 2) / 2) * n / 2 + 1, r * n / 4 + 1, n / 2 - 2, n / 4 - 2);
  }
};
const grain = (base: number[], amount: number): Draw => (c, n) => {
  const img = c.createImageData(n, n), w = (2 * Math.PI) / n;
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) * w, y = Math.floor(i / n) * w;
    const f = 1 + (rand(i) - 0.5) * amount + 0.025 * (Math.sin(x * 2 + Math.sin(y * 3)) + Math.sin(y * 2 + Math.sin(x)));
    img.data.set([base[0] * f, base[1] * f, base[2] * f, 255], i * 4);
  }
  c.putImageData(img, 0, 0);
};

/** `size` is the edge of one texture tile in metres. All textures are drawn here, so they only approximate real products. */
export const FLOORS: Record<string, { label: string; size: number; roughness: number; swatch: string; draw: Draw; /** Turns the pattern on the floor. */ turn?: number }> = {
  oak: { label: "Eiche", size: 2, roughness: 0.6, swatch: "#c9a777", draw: planks([201, 167, 119]) },
  walnut: { label: "Nussbaum", size: 2, roughness: 0.55, swatch: "#76523a", draw: planks([118, 82, 58]) },
  tile: { label: "Fliese hell", size: 1.2, roughness: 0.3, swatch: "#dad6cd", draw: tiles([218, 214, 205], [165, 160, 152]) },
  slate: { label: "Schiefer", size: 1.2, roughness: 0.45, swatch: "#4b5155", draw: tiles([75, 81, 85], [45, 48, 50]) },
  herringbone: { label: "Eiche Fischgrät", size: 0.96, roughness: 0.55, swatch: "#b98f5c", draw: herringbone([193, 156, 106]), turn: Math.PI / 4 },
  bigtile: { label: "Fliese 60 × 120", size: 2.4, roughness: 0.3, swatch: "#c9c4b8", draw: halfBond([201, 196, 184], [150, 146, 138]) },
  concrete: { label: "Beton", size: 3, roughness: 0.75, swatch: "#a3a19c", draw: grain([163, 161, 156], 0.06) },
  carpet: { label: "Teppich", size: 1, roughness: 1, swatch: "#b8aca0", draw: grain([184, 172, 160], 0.3) },
};
export const defaultFloor = (room: { outdoor: boolean }) => room.outdoor ? "concrete" : "oak";

const cache = new Map<string, CanvasTexture>();
export function floorTexture(id: string) {
  let t = cache.get(id);
  if (!t) {
    const el = document.createElement("canvas");
    el.width = el.height = 512;
    FLOORS[id].draw(el.getContext("2d")!, 512);
    t = new CanvasTexture(el);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.setScalar(1 / FLOORS[id].size);
    t.rotation = FLOORS[id].turn ?? 0;
    t.anisotropy = 8;
    cache.set(id, t);
  }
  return t;
}

/** Wall colours and painted areas by face key, floor materials by room id. */
export type Design = { walls: Record<string, string>; floors: Record<string, string>; areas: Record<string, Area[]>; items: Item[]; style?: string; /** Colour or wood of the ceiling, by slope and room. */ ceilings?: Record<string, string>;
  /** Skylights that are only planned, and how all skylights look, by their id. */ windows?: PlannedWindow[]; looks?: Record<string, Look>; /** Material of the roof outside. */ roof?: string };
export const ROOFS: Record<string, { label: string; color: string; dark: string; row: number; col: number; metal?: number }> = {
  tile: { label: "Dachziegel", color: "#8a4632", dark: "#653022", row: 0.34, col: 0.25 }, slate: { label: "Schiefer", color: "#565c63", dark: "#3d4248", row: 0.2, col: 0.3 },
  seam: { label: "Stehfalz", color: "#8b9297", dark: "#6d7478", row: 0, col: 0.5, metal: 0.5 }, metal: { label: "Metallplatten", color: "#6f777c", dark: "#565d61", row: 1, col: 1, metal: 0.5 },
};
export const PANELS = ["oak", "walnut", "concrete"];
/** Key of one part of a ceiling. The flat part has no id. */
export const ceilingKey = (id: string, room: string) => `${id || "flat"}:${room}`;
export type Variant = { id: string; name: string; design: Design };
/** All variants of one project. There is always at least one. */
export type Book = { variants: Variant[]; active: string; /** Own prices in euros by cost row, for all variants. */ prices?: Record<string, number> };
/** The backend accepts no more. */
export const MAX_VARIANTS = 12;
export const HEX = /^#[0-9a-f]{6}$/i;
const isArea = (a: Area) => HEX.test(String(a?.color)) && [a.left, a.width, a.bottom, a.height].every(Number.isFinite);
const isItem = (i: Item) => typeof i?.id === "string" && Object.hasOwn(KINDS, String(i.kind)) && [i.x, i.y, i.angle].every(Number.isFinite);

const entries = <T,>(o: Record<string, T> | undefined, ok: (v: T) => boolean) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => ok(v)));
function parseDesign(d: Partial<Design> | null | undefined): Design {
  return {
    walls: entries(d?.walls, (v) => HEX.test(String(v))),
    floors: entries(d?.floors, (v) => Object.hasOwn(FLOORS, String(v))),
    areas: entries(d?.areas, (v) => Array.isArray(v) && v.every(isArea)),
    items: Array.isArray(d?.items) ? d.items.filter(isItem) : [],
    ceilings: entries(d?.ceilings, (v) => HEX.test(String(v)) || PANELS.includes(String(v))),
    windows: Array.isArray(d?.windows) ? d.windows.filter(isWindow) : [],
    looks: Object.fromEntries(Object.entries(d?.looks ?? {}).map(([k, v]) => [k, parseLook(v)])),
    roof: Object.hasOwn(ROOFS, String(d?.roof)) ? d!.roof : undefined,
    style: isStyle(d?.style) ? d.style : undefined,
  };
}
/** The flat with the skylights of one design. `base` is the flat as confirmed. */
export function sceneOf(plan: Plan, base: Scene, windows?: PlannedWindow[]): Scene {
  if (!windows?.length) return base;
  const list = mergeWindows(plan.roof_openings, windows), upright = (l: typeof list) => JSON.stringify(l.filter((o) => o.extension === "vertical"));
  // Only upright parts cut walls, so only they need a new flat.
  return upright(list) === upright(plan.roof_openings) ? withWindows(base, list) : buildScene({ ...plan, roof_openings: list });
}
export const copyOf = (v: Variant, name: string): Variant => ({ ...v, id: newId(), name: name.slice(0, 80) });

/** Never fails. A design from before there were variants becomes the first variant. */
export function parseBook(raw: unknown): Book {
  const book = raw as Partial<Book> | null;
  const list: Variant[] = Array.isArray(book?.variants) ? book.variants : [];
  const variants = list.filter((v) => typeof v?.id === "string" && typeof v.name === "string").map((v) => ({ id: v.id, name: v.name, design: parseDesign(v.design) }));
  if (!variants.length) variants.push({ id: newId(), name: "Variante 1", design: parseDesign(raw as Partial<Design> | null) });
  return { variants, active: variants.find((v) => v.id === book?.active)?.id ?? variants[0].id, prices: entries(book?.prices, (v) => typeof v === "number" && v >= 0) };
}

export function loadBook(id: string): Book {
  try {
    return parseBook(JSON.parse(localStorage.getItem(`design:${id}`) ?? "null"));
  } catch {
    return parseBook(null);
  }
}
export async function saveBook(id: string, book: Book) {
  try {
    localStorage.setItem(`design:${id}`, JSON.stringify(book));
  } catch {
    throw new Error("Dein Browser lässt kein Speichern zu");
  }
}

/** Saves to the database, one request at a time. Changes made meanwhile are saved together afterwards. */
export function saver(id: string, revision: number) {
  let next: Book | null = null, busy: Promise<void> | null = null;
  const run = async () => {
    while (next) {
      const book: Book = next;
      next = null;
      revision = (await send<{ revision: number }>("PUT", `/projects/${id}/designs`, { revision, book })).revision;
    }
  };
  return (book: Book) => {
    next = book;
    return busy ??= run().finally(() => { busy = null; });
  };
}

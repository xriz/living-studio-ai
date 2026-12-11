import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { isStyle, KINDS, type Area, type Item } from "./furniture.ts";
import { newId, send } from "./plan.ts";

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
export const FLOORS: Record<string, { label: string; size: number; roughness: number; swatch: string; draw: Draw }> = {
  oak: { label: "Eiche", size: 2, roughness: 0.6, swatch: "#c9a777", draw: planks([201, 167, 119]) },
  walnut: { label: "Nussbaum", size: 2, roughness: 0.55, swatch: "#76523a", draw: planks([118, 82, 58]) },
  tile: { label: "Fliese hell", size: 1.2, roughness: 0.3, swatch: "#dad6cd", draw: tiles([218, 214, 205], [165, 160, 152]) },
  slate: { label: "Schiefer", size: 1.2, roughness: 0.45, swatch: "#4b5155", draw: tiles([75, 81, 85], [45, 48, 50]) },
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
    t.anisotropy = 8;
    cache.set(id, t);
  }
  return t;
}

/** Wall colours and painted areas by face key, floor materials by room id. */
export type Design = { walls: Record<string, string>; floors: Record<string, string>; areas: Record<string, Area[]>; items: Item[]; style?: string };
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
    style: isStyle(d?.style) ? d.style : undefined,
  };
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

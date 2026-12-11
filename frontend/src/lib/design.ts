import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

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

/** Wall colours by face key, floor materials by room id. */
export type Design = { walls: Record<string, string>; floors: Record<string, string> };

// shortcut: designs live in this browser only, move to the database with the design variants
export function loadDesign(id: string): Design {
  const entries = (o: unknown, ok: (v: unknown) => boolean) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => ok(v)));
  try {
    const d = JSON.parse(localStorage.getItem(`design:${id}`) ?? "{}");
    return {
      walls: entries(d.walls, (v) => /^#[0-9a-f]{6}$/i.test(String(v))),
      floors: entries(d.floors, (v) => Object.hasOwn(FLOORS, String(v))),
    };
  } catch {
    return { walls: {}, floors: {} };
  }
}
export function saveDesign(id: string, d: Design) {
  try {
    localStorage.setItem(`design:${id}`, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

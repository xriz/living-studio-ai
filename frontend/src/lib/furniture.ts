import { contains, newId } from "./plan.ts";
import { faceKey, type Piece, type Scene, type SceneRoom } from "./scene.ts";

type Role = "wood" | "fabric" | "accent" | "white" | "dark" | "green" | "glass" | "light";
/** Box: colour role, centre x, bottom y, centre z, then its size. Local axes: x right, z to the front, back of the piece at -z. */
export type Part = [Role, number, number, number, number, number, number];
/** `corner` pieces go to the end of a wall, others to its middle. `free` pieces stand in the room.
 * `lamp` is the height of the bulb. With `hangs` all heights count from the ceiling, and the piece is in nobody's way. */
type Kind = { label: string; w: number; d: number; h: number; corner?: boolean; free?: boolean; lamp?: number; hangs?: boolean; parts: Part[] };
/** x and y are plan coordinates like the walls, so a new scale or a shifted centre moves the furniture along. */
export type Item = { id: string; kind: string; x: number; y: number; angle: number };
export type Spot = { x: number; z: number; angle: number };
export type Style = { label: string; wall: string; floor: string; wet: string; colors: Record<Role, string> };
/** Painted rectangle on a wall face in metres, seen from inside the room: from the left, from the floor. */
export type Area = { left: number; width: number; bottom: number; height: number; color: string };

const legs = (w: number, d: number, h: number, role: Role = "wood"): Part[] =>
  [-1, 1].flatMap((a) => [-1, 1].map((b): Part => [role, a * (w / 2 - 0.05), 0, b * (d / 2 - 0.05), 0.05, h, 0.05]));
const chair = (x: number, z: number, back: 1 | -1): Part[] => [
  ["wood", x, 0, z, 0.36, 0.42, 0.36], ["fabric", x, 0.42, z, 0.42, 0.06, 0.42], ["wood", x, 0.48, z + back * 0.19, 0.42, 0.37, 0.04]];
const bed = (w: number, pillows: number[]): Part[] => [
  ["wood", 0, 0, -1, w, 0.95, 0.06], ["wood", 0, 0.1, 0.03, w, 0.18, 2], ["white", 0, 0.28, 0.03, w - 0.08, 0.2, 1.94],
  ["fabric", 0, 0.3, 0.33, w - 0.02, 0.21, 1.36], ...pillows.map((x): Part => ["white", x, 0.48, -0.7, 0.65, 0.12, 0.4])];

export const KINDS: Record<string, Kind> = {
  sofa: { label: "Sofa", w: 2.1, d: 0.9, h: 0.8, parts: [["fabric", 0, 0.1, 0, 2.1, 0.32, 0.9], ["fabric", 0, 0.42, -0.35, 2.1, 0.38, 0.2], ["fabric", -0.97, 0.42, 0, 0.16, 0.2, 0.9], ["fabric", 0.97, 0.42, 0, 0.16, 0.2, 0.9], ["accent", -0.6, 0.42, -0.2, 0.4, 0.36, 0.12]] },
  armchair: { label: "Sessel", w: 0.85, d: 0.85, h: 0.8, parts: [["accent", 0, 0.1, 0, 0.85, 0.32, 0.85], ["accent", 0, 0.42, -0.33, 0.85, 0.38, 0.18], ["accent", -0.36, 0.42, 0, 0.12, 0.18, 0.85], ["accent", 0.36, 0.42, 0, 0.12, 0.18, 0.85]] },
  coffee: { label: "Couchtisch", w: 1.1, d: 0.6, h: 0.4, free: true, parts: [["wood", 0, 0.36, 0, 1.1, 0.04, 0.6], ...legs(1.1, 0.6, 0.36)] },
  tv: { label: "TV-Möbel", w: 1.6, d: 0.42, h: 1.25, parts: [["wood", 0, 0.08, 0, 1.6, 0.4, 0.42], ["dark", 0, 0.52, -0.1, 1.3, 0.73, 0.04]] },
  shelf: { label: "Regal", w: 1, d: 0.35, h: 2, corner: true, parts: [["wood", -0.48, 0, 0, 0.04, 2, 0.35], ["wood", 0.48, 0, 0, 0.04, 2, 0.35], ["wood", 0, 0, -0.165, 0.96, 2, 0.02], ...[0.05, 0.5, 0.97, 1.44, 1.96].map((y): Part => ["wood", 0, y, 0, 0.92, 0.04, 0.35]), ["accent", -0.2, 0.54, 0, 0.45, 0.3, 0.22], ["white", 0.2, 1.01, 0, 0.4, 0.28, 0.22], ["dark", -0.15, 1.48, 0, 0.5, 0.26, 0.2]] },
  dining: { label: "Esstisch mit Stühlen", w: 1.6, d: 1.7, h: 0.85, free: true, parts: [["wood", 0, 0.71, 0, 1.6, 0.04, 0.9], ...legs(1.5, 0.85, 0.71), ...[-0.4, 0.4].flatMap((x) => [...chair(x, -0.6, -1), ...chair(x, 0.6, 1)])] },
  bed2: { label: "Doppelbett", w: 1.8, d: 2.06, h: 0.95, parts: bed(1.8, [-0.43, 0.43]) },
  bed1: { label: "Einzelbett", w: 1, d: 2.06, h: 0.95, corner: true, parts: bed(1, [0]) },
  night: { label: "Nachttisch", w: 0.45, d: 0.4, h: 0.5, parts: [["wood", 0, 0.1, 0, 0.45, 0.4, 0.4], ["white", 0, 0.28, 0.201, 0.39, 0.16, 0.01]] },
  wardrobe: { label: "Kleiderschrank", w: 2, d: 0.6, h: 2.1, corner: true, parts: [["white", 0, 0, 0, 2, 2.1, 0.58], ...[-0.5, 0, 0.5].map((x): Part => ["dark", x, 0.05, 0.291, 0.008, 2, 0.01])] },
  kitchen: { label: "Küchenzeile", w: 2.4, d: 0.62, h: 0.94, corner: true, parts: [["white", 0, 0.1, -0.01, 2.4, 0.8, 0.58], ["wood", 0, 0.9, 0, 2.4, 0.04, 0.62], ["dark", 0.6, 0.94, 0, 0.58, 0.006, 0.5], ["glass", -0.5, 0.94, 0, 0.55, 0.006, 0.42], ...[-0.6, 0, 0.6].map((x): Part => ["dark", x, 0.12, 0.281, 0.008, 0.76, 0.004])] },
  fridge: { label: "Kühlschrank", w: 0.6, d: 0.65, h: 1.85, corner: true, parts: [["white", 0, 0, 0, 0.6, 1.85, 0.65], ["dark", 0, 1.2, 0.326, 0.58, 0.01, 0.004], ["dark", 0.24, 0.8, 0.34, 0.02, 0.34, 0.03]] },
  desk: { label: "Schreibtisch mit Stuhl", w: 1.4, d: 1.2, h: 0.85, parts: [["wood", 0, 0.71, -0.25, 1.4, 0.04, 0.7], ...legs(1.4, 0.7, 0.71).map(([r, x, y, z, ...s]): Part => [r, x, y, z - 0.25, ...s]), ["dark", 0, 0.75, -0.45, 0.6, 0.38, 0.03], ...chair(0, 0.32, 1)] },
  shoes: { label: "Schuhschrank", w: 0.9, d: 0.3, h: 1, corner: true, parts: [["white", 0, 0, 0, 0.9, 0.97, 0.3], ["wood", 0, 0.97, 0, 0.9, 0.03, 0.3]] },
  tub: { label: "Badewanne", w: 1.7, d: 0.75, h: 0.56, corner: true, parts: [["white", 0, 0, 0, 1.7, 0.55, 0.75], ["glass", 0, 0.55, 0, 1.5, 0.01, 0.55]] },
  shower: { label: "Dusche", w: 0.9, d: 0.9, h: 2, corner: true, parts: [["white", 0, 0, 0, 0.9, 0.06, 0.9], ["glass", 0.44, 0.06, 0, 0.015, 1.94, 0.9], ["dark", 0, 1.95, -0.3, 0.25, 0.02, 0.25]] },
  basin: { label: "Waschtisch", w: 0.6, d: 0.48, h: 0.88, parts: [["wood", 0, 0.35, 0, 0.58, 0.4, 0.44], ["white", 0, 0.75, 0, 0.6, 0.13, 0.48], ["glass", 0, 1.1, -0.22, 0.6, 0.8, 0.02]] },
  toilet: { label: "WC", w: 0.4, d: 0.6, h: 0.8, parts: [["white", 0, 0, 0.05, 0.36, 0.42, 0.5], ["white", 0, 0.4, -0.22, 0.4, 0.4, 0.16]] },
  plant: { label: "Pflanze", w: 0.45, d: 0.45, h: 1.2, corner: true, parts: [["accent", 0, 0, 0, 0.32, 0.35, 0.32], ["green", 0, 0.35, 0, 0.06, 0.4, 0.06], ["green", 0, 0.6, 0, 0.45, 0.3, 0.3], ["green", 0, 0.75, 0, 0.28, 0.45, 0.44]] },
  pendant: { label: "Deckenleuchte", w: 0.5, d: 0.5, h: 0, free: true, hangs: true, lamp: -0.5, parts: [["dark", 0, -0.35, 0, 0.015, 0.35, 0.015], ["light", 0, -0.5, 0, 0.42, 0.16, 0.42]] },
  floorlamp: { label: "Stehleuchte", w: 0.4, d: 0.4, h: 1.6, corner: true, lamp: 1.45, parts: [["dark", 0, 0, 0, 0.28, 0.03, 0.28], ["dark", 0, 0.03, 0, 0.025, 1.3, 0.025], ["light", 0, 1.3, 0, 0.34, 0.28, 0.34]] },
  outdoor: { label: "Balkonmöbel", w: 0.6, d: 1.5, h: 0.85, free: true, parts: [["wood", 0, 0.69, 0, 0.6, 0.03, 0.55], ...legs(0.5, 0.5, 0.69), ...chair(0, -0.52, -1), ...chair(0, 0.52, 1)] },
};

const base = { white: "#f0eeea", dark: "#2b2d2f", green: "#5d7f55", glass: "#b9cfd6", light: "#fff1d6" };
export const STYLES: Record<string, Style> = {
  scandi: { label: "Skandinavisch", wall: "#f4f2ec", floor: "oak", wet: "tile", colors: { ...base, wood: "#cfae80", fabric: "#aab3b5", accent: "#6f8796" } },
  modern: { label: "Modern", wall: "#f4f2ec", floor: "concrete", wet: "slate", colors: { ...base, wood: "#4c4743", fabric: "#5b6064", accent: "#b9825f" } },
  classic: { label: "Landhaus", wall: "#d9c7a7", floor: "walnut", wet: "tile", colors: { ...base, wood: "#7c573d", fabric: "#cfc3ac", accent: "#9aa88f" } },
};
export const DEFAULT_STYLE = "scandi";
export const isStyle = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(STYLES, v);

/** Walls and floors of the whole flat in one style. */
export function styled(scene: Scene, id: string) {
  const style = STYLES[id], inside = scene.rooms.filter((r) => !r.outdoor);
  return {
    style: id,
    walls: Object.fromEntries(scene.pieces.flatMap((p) => p.rooms.filter((r) => inside.some((i) => i.id === r)).map((r) => [faceKey(p.wall, r), style.wall]))),
    floors: Object.fromEntries(inside.map((r) => [r.id, r.fn === "bathroom" ? style.wet : style.floor])),
  };
}

type Rect = Spot & { w: number; d: number };
type Block = { rect: Rect; front?: Rect };
export const toWorld = (scene: Scene, i: Item): Spot => ({ x: (i.x - scene.origin[0]) * scene.scale, z: (i.y - scene.origin[1]) * scene.scale, angle: i.angle });
export const toItem = (scene: Scene, kind: string, s: Spot, id = newId()): Item =>
  ({ id, kind, x: s.x / scene.scale + scene.origin[0], y: s.z / scene.scale + scene.origin[1], angle: s.angle });

const local = (s: Spot, x: number, z: number): [number, number] => {
  const c = Math.cos(s.angle), n = Math.sin(s.angle);
  return [s.x + x * c - z * n, s.z + x * n + z * c];
};
const corners = (r: Rect) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => local(r, a * r.w / 2, b * r.d / 2));
/** Separating axis test for two turned rectangles. */
function overlap(a: Rect, b: Rect) {
  const p = corners(a), q = corners(b);
  return [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2].every((t) => {
    const on = (c: [number, number][]) => c.map(([x, z]) => x * Math.cos(t) + z * Math.sin(t));
    const u = on(p), v = on(q);
    return Math.min(...u) < Math.max(...v) - 1e-6 && Math.min(...v) < Math.max(...u) - 1e-6;
  });
}
const rectOf = (kind: string, s: Spot): Rect => ({ ...s, w: KINDS[kind].w, d: KINDS[kind].d });

/** Does the piece lie in the room completely? Edges are checked too, because rooms need not be convex. */
function within(room: SceneRoom, r: Rect) {
  const c = corners({ ...r, w: r.w - 0.02, d: r.d - 0.02 });
  return c.every(([x, z], i) => [0, 0.25, 0.5, 0.75].every((t) => {
    const [a, b] = c[(i + 1) % 4];
    return contains(room.polygon, x + (a - x) * t, z + (b - z) * t);
  })) && !room.polygon.some(([x, z]) => overlap({ ...r, w: r.w - 0.02, d: r.d - 0.02 }, { x, z, angle: 0, w: 0.001, d: 0.001 }));
}
export const roomOf = (scene: Scene, kind: string, s: Spot) => scene.rooms.find((r) => within(r, rectOf(kind, s)));

const blockOf = (kind: string, s: Spot): Block => {
  const k = KINDS[kind];
  if (k.free) return { rect: rectOf(kind, s) };
  const [x, z] = local(s, 0, k.d / 2 + 0.25);
  return { rect: rectOf(kind, s), front: { x, z, angle: s.angle, w: k.w, d: 0.5 } };
};
function fits(scene: Scene, room: SceneRoom, kind: string, s: Spot, blocks: Block[]) {
  const k = KINDS[kind], me = blockOf(kind, s);
  return within(room, me.rect) && (k.hangs || scene.openings.every((o) => o.kind === "window"
      ? k.h < 1 || !overlap(me.rect, { x: o.x, z: o.z, angle: o.angle, w: o.width, d: o.thickness + 0.9 })
      : !overlap(me.rect, { x: o.x, z: o.z, angle: o.angle, w: o.width + 0.1, d: o.thickness + 1.8 }))
    && blocks.every((b) => !overlap(me.rect, b.rect) && !(b.front && overlap(me.rect, b.front)) && !(me.front && overlap(me.front, b.rect))));
}

/** All places with the back to a wall, or in the free room. Best first. */
function spots(scene: Scene, room: SceneRoom, kind: string, blocks: Block[], rate?: (s: Spot) => number): Spot[] {
  const k = KINDS[kind], found: { s: Spot; score: number }[] = [];
  const offer = (s: Spot, score: number) => { if (fits(scene, room, kind, s, blocks)) found.push({ s, score: rate ? rate(s) : score }); };
  if (k.free) {
    const xs = room.polygon.map((p) => p[0]), zs = room.polygon.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.2) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.2)
      for (const angle of [0, Math.PI / 2]) offer({ x, z, angle }, -Math.hypot(x - room.centre[0], z - room.centre[1]));
  } else room.polygon.forEach(([ax, az], i) => {
    const [bx, bz] = room.polygon[(i + 1) % room.polygon.length], l = Math.hypot(bx - ax, bz - az);
    if (l < k.w) return;
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    const side = contains(room.polygon, (ax + bx) / 2 - uz * 0.03, (az + bz) / 2 + ux * 0.03) ? 1 : -1;
    const nx = -uz * side, nz = ux * side, off = k.d / 2 + 0.02, steps = Math.max(1, Math.round((l - k.w) / 0.1));
    for (let n = 0; n <= steps; n++) {
      const t = k.w / 2 + 0.02 + Math.max(0, l - k.w - 0.04) * n / steps;
      offer({ x: ax + ux * t + nx * off, z: az + uz * t + nz * off, angle: Math.atan2(-nx, nz) },
        k.corner ? -Math.min(t, l - t) : l * 0.3 - Math.abs(t - l / 2));
    }
  });
  return found.sort((a, b) => b.score - a.score).map((f) => f.s);
}

const blocksOf = (scene: Scene, items: Item[]) => items.filter((i) => !KINDS[i.kind].hangs).map((i) => blockOf(i.kind, toWorld(scene, i)));
/** A good free place for one more piece, else the middle of the room. */
export function spotFor(scene: Scene, room: SceneRoom, kind: string, items: Item[]): Spot {
  return spots(scene, room, kind, blocksOf(scene, items))[0] ?? { x: room.centre[0], z: room.centre[1], angle: 0 };
}

function wanted({ fn, area, outdoor }: SceneRoom): string[] {
  return [...furnitureFor(fn, area), ...outdoor ? [] : ["pendant"]];
}
function furnitureFor(fn: string, area: number): string[] {
  switch (fn) {
    case "living": return ["sofa", "coffee", "tv", ...area > 22 ? ["dining"] : [], "shelf", "armchair", "floorlamp", "plant"];
    case "bedroom": case "guest": return [area < 9 ? "bed1" : "bed2", "night", "night", "wardrobe", "plant"];
    case "child": return ["bed1", "desk", "wardrobe", "shelf"];
    case "office": return ["desk", "shelf", "shelf", "plant"];
    case "kitchen": return ["kitchen", "fridge", "dining"];
    case "dining": return ["dining", "shelf", "plant"];
    case "bathroom": return [area > 5 ? "tub" : "shower", "toilet", "basin"];
    case "hall": return ["shoes"];
    case "storage": return ["shelf", "shelf"];
    case "balcony": case "terrace": return ["outdoor", "plant"];
    default: return [];
  }
}

/** Furnishes a room by its function and hangs a lamp in it. Doors stay clear, tall pieces keep away from windows. What does not fit is left out. `kept` pieces stay where they are. */
export function furnish(scene: Scene, room: SceneRoom, kinds = wanted(room), kept: Item[] = []): Item[] {
  const placed: { kind: string; s: Spot; item?: Item }[] = kept.map((item) => ({ kind: item.kind, s: toWorld(scene, item), item }));
  // Other pieces are placed around these.
  const first = (kind: string) => ["sofa", "bed1", "bed2"].includes(kind) ? 0 : 1;
  for (const kind of kinds.toSorted((a, b) => first(a) - first(b))) {
    const blocks = placed.filter((p) => !KINDS[p.kind].hangs).map((p) => blockOf(p.kind, p.s));
    const sofa = placed.find((p) => p.kind === "sofa"), bed = placed.find((p) => p.kind === "bed1" || p.kind === "bed2");
    const tv = placed.find((p) => p.kind === "tv");
    if (sofa && tv) { // keep the view from the sofa to the television free
      const x = (sofa.s.x + tv.s.x) / 2, z = (sofa.s.z + tv.s.z) / 2, dx = tv.s.x - sofa.s.x, dz = tv.s.z - sofa.s.z;
      blocks.push({ rect: { x, z, angle: Math.atan2(dz, dx), w: Math.hypot(dx, dz), d: 1.4 } });
    }
    let s: Spot | undefined;
    if (kind === "coffee") {
      if (!sofa) continue;
      const [x, z] = local(sofa.s, 0, KINDS.sofa.d / 2 + 0.52 + KINDS.coffee.d / 2);
      const c = { x, z, angle: sofa.s.angle };
      if (fits(scene, room, kind, c, blocks)) s = c;
    } else if (kind === "night") {
      if (!bed) continue;
      const k = KINDS[bed.kind];
      s = [-1, 1].map((a) => { const [x, z] = local(bed.s, a * (k.w / 2 + 0.05 + KINDS.night.w / 2), -k.d / 2 + KINDS.night.d / 2); return { x, z, angle: bed.s.angle }; })
        .find((c) => fits(scene, room, kind, c, blocks));
    } else if (kind === "tv" && sofa) {
      // Opposite the sofa, as central as possible.
      s = spots(scene, room, kind, blocks, (t) => {
        const c = Math.cos(sofa.s.angle), n = Math.sin(sofa.s.angle);
        return (Math.cos(t.angle - sofa.s.angle) < -0.9 ? 0 : -100) - Math.abs((t.x - sofa.s.x) * c + (t.z - sofa.s.z) * n);
      })[0];
    } else s = spots(scene, room, kind, blocks)[0];
    if (s) placed.push({ kind, s });
  }
  return placed.map((p) => p.item ?? toItem(scene, p.kind, p.s));
}

/** Furniture as obstacles. Whoever stands inside a piece already must not get pushed through a wall. */
export function obstacles(scene: Scene, items: Item[], x: number, z: number): Piece[] {
  return items.flatMap((i) => {
    const s = toWorld(scene, i), k = KINDS[i.kind];
    if (k.hangs || overlap({ ...s, w: k.w, d: k.d }, { x, z, angle: 0, w: 0.01, d: 0.01 })) return [];
    return [{ wall: "", x: s.x, z: s.z, from: 0, length: k.w, y0: 0, y1: k.h, thickness: k.d, angle: s.angle, rooms: ["", ""] as [string, string] }];
  });
}

/** A free place in a corner that overlooks the room, for presenting it. */
export function viewpoint(scene: Scene, items: Item[], room: SceneRoom): { at: [number, number]; yaw: number } {
  const [cx, cz] = room.centre, standing = items.filter((i) => !KINDS[i.kind].hangs).length;
  let best = 0, view: ReturnType<typeof viewpoint> = { at: room.centre, yaw: 0 };
  for (const [vx, vz] of room.polygon) {
    const l = Math.hypot(vx - cx, vz - cz), d = l - 0.6;
    if (d <= best) continue;
    const x = cx + (vx - cx) / l * d, z = cz + (vz - cz) / l * d;
    // Pieces that contain the point are missing among the obstacles.
    if (!contains(room.polygon, x, z) || obstacles(scene, items, x, z).length < standing) continue;
    best = d;
    view = { at: [x, z], yaw: Math.atan2(x - cx, z - cz) };
  }
  return view;
}

const facing = (p: Piece, room: string) => p.rooms[0] === room ? 1 : -1;
/** Visible part of a wall face, as distances along the wall. */
function span(scene: Scene, wall: string, room: string): [number, number] {
  const own = scene.pieces.filter((p) => p.wall === wall && p.rooms.includes(room));
  if (!own.length) return [0, 0];
  const p = own[0], ux = Math.cos(p.angle), uz = Math.sin(p.angle);
  const along = (x: number, z: number) => (x - p.x) * ux + (z - p.z) * uz + p.from + p.length / 2;
  const edge = (scene.rooms.find((r) => r.id === room)?.polygon ?? [])
    .filter(([x, z]) => Math.abs((z - p.z) * ux - (x - p.x) * uz) < p.thickness / 2 + 0.06).map(([x, z]) => along(x, z));
  const all = edge.length > 1 ? edge : own.flatMap((o) => [o.from, o.from + o.length]);
  return [Math.min(...all), Math.max(...all)];
}
export const faceWidth = (scene: Scene, wall: string, room: string) => { const [a, b] = span(scene, wall, room); return b - a; };

/** Thin boxes in front of the wall, one per wall piece, so that openings stay free. */
export function areaBoxes(scene: Scene, areas: Record<string, Area[]>): (Piece & { color: string })[] {
  const keys = new Set(scene.pieces.flatMap((p) => p.rooms.map((r) => `${p.wall} ${r}`)));
  return [...keys].flatMap((k) => {
    const [wall, room] = k.split(" "), list = areas[faceKey(wall, room)];
    if (!list) return [];
    const [t0, t1] = span(scene, wall, room);
    return scene.pieces.filter((p) => p.wall === wall && p.rooms.includes(room)).flatMap((p) => list.flatMap((a, i) => {
      const side = facing(p, room), start = side === 1 ? t0 + a.left : t1 - a.left - a.width;
      const from = Math.max(t0, p.from, start), to = Math.min(t1, p.from + p.length, start + a.width);
      const y0 = Math.max(p.y0, a.bottom), y1 = Math.min(p.y1, a.bottom + a.height);
      if (to - from < 0.005 || y1 - y0 < 0.005) return [];
      const shift = (from + to) / 2 - p.from - p.length / 2, out = side * (p.thickness / 2 + 0.002 + i * 0.001);
      const ux = Math.cos(p.angle), uz = Math.sin(p.angle);
      return [{ ...p, x: p.x + ux * shift - uz * out, z: p.z + uz * shift + ux * out, from, length: to - from, y0, y1, thickness: 0.004, color: a.color }];
    }));
  });
}

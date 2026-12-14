import { KINDS, partsOf, toWorld, type Item } from "./furniture.ts";
import { newId, type RoofOpening } from "./plan.ts";
import { heightOf, heights, rectOf, type Pt, type Rect } from "./roof.ts";
import { roomAt, type Piece, type Scene, type SceneRoom } from "./scene.ts";

export type V3 = [number, number, number];
/** `max` is the widest opening in degrees. Generic planning values, not those of a manufacturer. */
type Model = { label: string; hinge: "none" | "centre" | "high" | "top" | "side" | "balcony"; max: number; flat?: boolean; dome?: boolean; motor?: boolean; hint?: string };
export const MODELS: Record<string, Model> = {
  pivot: { label: "Schwingfenster", hinge: "centre", max: 50 },
  top: { label: "Klappfenster", hinge: "top", max: 45 },
  toppivot: { label: "Klapp-Schwingfenster", hinge: "top", max: 45 },
  high: { label: "Hochschwingfenster", hinge: "high", max: 50 },
  side: { label: "Seitlich öffnend", hinge: "side", max: 80 },
  fixed: { label: "Festverglasung", hinge: "none", max: 0 },
  electric: { label: "Elektrisches Schwingfenster", hinge: "centre", max: 30, motor: true },
  solar: { label: "Solar-Schwingfenster", hinge: "centre", max: 30, motor: true },
  exit: { label: "Dachausstieg", hinge: "side", max: 85 },
  balcony: { label: "Dachbalkon (Konzept)", hinge: "balcony", max: 60, hint: "Nur eine Vorstellung, keine Konstruktion: Geländer, Dichtung und Statik muss ein Fachbetrieb planen." },
  flatfixed: { label: "Flachdachfenster fest", hinge: "none", max: 0, flat: true },
  flatopen: { label: "Flachdachfenster elektrisch", hinge: "top", max: 30, flat: true, motor: true },
  dome: { label: "Lichtkuppel", hinge: "none", max: 0, flat: true, dome: true },
};
export const modelOf = (o: RoofOpening) => MODELS[o.model ?? ""] ?? MODELS[o.roof_id ? "pivot" : "flatfixed"];
/** Width and height in centimetres. Common sizes for planning, not products. */
export const SIZES: Pt[] = [[55, 78], [55, 98], [66, 98], [66, 118], [78, 98], [78, 118], [78, 140], [78, 160], [94, 118], [94, 140], [94, 252], [114, 118], [114, 140], [134, 98], [134, 140]];

/** How a window looks and what state it is in. Belongs to the design, never to the building. `open`, `innerAt` and `outerAt` go from 0 to 1. */
export type Look = { frame: string; cover: string; glass: string; lining: "bevel" | "straight"; liningColor: string; open: number; inner: string; innerAt: number; outer: string; outerAt: number; fabric: string };
export const DEFAULT_LOOK: Look = { frame: "white", cover: "anthracite", glass: "clear", lining: "bevel", liningColor: "#f7f6f2", open: 0, inner: "none", innerAt: 0, outer: "none", outerAt: 0, fabric: "#d8d2c4" };
type Surface = { label: string; color: string; metal?: number; rough: number };
export const FRAMES: Record<string, Surface> = {
  white: { label: "Weiß", color: "#f3f3f0", rough: 0.5 }, pine: { label: "Kiefer", color: "#d9b27c", rough: 0.6 }, oak: { label: "Eiche", color: "#b08a58", rough: 0.6 },
  anthracite: { label: "Anthrazit", color: "#3a3f44", rough: 0.5 }, black: { label: "Schwarz", color: "#1d1d1f", rough: 0.5 }, alu: { label: "Aluminium", color: "#b9bdc1", metal: 0.8, rough: 0.35 },
};
export const COVERS: Record<string, Surface> = {
  anthracite: { label: "Anthrazit", color: "#44494e", metal: 0.4, rough: 0.5 }, alu: { label: "Aluminium", color: "#b9bdc1", metal: 0.8, rough: 0.35 }, zinc: { label: "Zinkoptik", color: "#8f979c", metal: 0.6, rough: 0.5 },
  copper: { label: "Kupferoptik", color: "#a8643c", metal: 0.7, rough: 0.45 }, black: { label: "Schwarz", color: "#1d1d1f", metal: 0.4, rough: 0.5 },
};
/** `light` is the share of light that comes through. Rounded values for comparison. */
export const GLASS: Record<string, { label: string; light: number; color: string; opacity: number; rough: number }> = {
  clear: { label: "Klarglas", light: 0.8, color: "#cfe3ea", opacity: 0.16, rough: 0.05 }, thermal: { label: "Wärmeschutz, dreifach", light: 0.7, color: "#c9ddd6", opacity: 0.2, rough: 0.05 },
  sun: { label: "Sonnenschutz", light: 0.45, color: "#8fa9b5", opacity: 0.38, rough: 0.08 }, tinted: { label: "Getönt", light: 0.35, color: "#6f6a62", opacity: 0.5, rough: 0.08 },
  frosted: { label: "Milchglas", light: 0.65, color: "#eef2f3", opacity: 0.85, rough: 0.8 },
};
type Shade = { label: string; light: number; slats?: boolean };
export const INNER: Record<string, Shade> = {
  none: { label: "Keine", light: 1 }, blackout: { label: "Verdunkelungsrollo", light: 0.01 }, sheer: { label: "Lichtdurchlässiges Rollo", light: 0.5 }, privacy: { label: "Sichtschutzrollo", light: 0.35 },
  pleated: { label: "Plissee", light: 0.4 }, honeycomb: { label: "Wabenplissee", light: 0.25 }, blinds: { label: "Jalousie", light: 0.3, slats: true }, insect: { label: "Insektenschutz", light: 0.8 },
};
export const OUTER: Record<string, Shade> = {
  none: { label: "Keine", light: 1 }, shutter: { label: "Außenrollladen", light: 0 }, awning: { label: "Hitzeschutzmarkise", light: 0.25 }, slats: { label: "Außenjalousie", light: 0.15, slats: true },
};
/** Share of the light that comes through glass and shades. */
export const transmission = (l: Look) => GLASS[l.glass].light * (1 - l.innerAt * (1 - INNER[l.inner].light)) * (1 - l.outerAt * (1 - OUTER[l.outer].light));

/** Never fails, what is missing or wrong becomes the default. */
export function parseLook(v: unknown): Look {
  const o = (v ?? {}) as Record<string, unknown>, d = DEFAULT_LOOK, hex = /^#[0-9a-f]{6}$/i;
  const key = (k: keyof Look, list: object) => typeof o[k] === "string" && (Object.hasOwn(list, o[k]) || k === "frame" && hex.test(o[k]) || k === "cover" && hex.test(o[k])) ? o[k] : d[k];
  const part = (k: keyof Look) => typeof o[k] === "number" && o[k] >= 0 && o[k] <= 1 ? o[k] : 0;
  const color = (k: keyof Look) => hex.test(String(o[k])) ? String(o[k]) : d[k];
  return { frame: key("frame", FRAMES), cover: key("cover", COVERS), glass: key("glass", GLASS), lining: o.lining === "straight" ? "straight" : "bevel", liningColor: color("liningColor"),
    open: part("open"), inner: key("inner", INNER), innerAt: part("innerAt"), outer: key("outer", OUTER), outerAt: part("outerAt"), fabric: color("fabric") } as Look;
}
export const surface = (list: Record<string, Surface>, v: string): Surface => list[v] ?? { label: v, color: v, rough: 0.5 };

/** Planned in a design: a new skylight, or with the id of an existing one its replacement. */
export type PlannedWindow = RoofOpening & { removed?: boolean };
export const isWindow = (o: PlannedWindow) => typeof o?.id === "string" && typeof o.roof_id === "string" && o.kind === "skylight" && [o.offset, o.width, o.start, o.depth].every(Number.isFinite) && o.width > 0 && o.depth > 0;
export const mergeWindows = (confirmed: RoofOpening[], planned: PlannedWindow[] = []): RoofOpening[] => [
  ...confirmed.flatMap((o) => { const p = planned.find((x) => x.id === o.id); return p ? p.removed ? [] : [p] : [o]; }),
  ...planned.filter((p) => !p.removed && !confirmed.some((o) => o.id === p.id)),
];
/** The scene of one design. Skylights do not change walls, rooms or heights, so all of those stay the same objects. */
export const withWindows = (scene: Scene, list: RoofOpening[]): Scene => ({
  ...scene, roofs: { ...scene.roofs, openings: list.flatMap((o) => rectOf(o, scene.roofs.planes, scene.origin, scene.scale) ?? []) },
});
export const skylights = (scene: Scene) => scene.roofs.openings.filter((o) => o.kind === "skylight");

/** Thickness of the roof in metres, an assumption. */
export const ROOF = 0.25;
/** Where a window sits: middle of it on the ceiling, its axes (X along, Y up the slope, Z out of the roof) and its true size. */
export type Frame = { o: V3; X: V3; Y: V3; Z: V3; w: number; h: number; pitch: number };
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const planeOf = (scene: Scene, id: string) => scene.roofs.planes.find((p) => p.id === id);
export function frameOf(scene: Scene, r: Rect): Frame {
  const p = planeOf(scene, r.roof), x = (r.corners[0][0] + r.corners[2][0]) / 2, z = (r.corners[0][1] + r.corners[2][1]) / 2;
  const pitch = p ? Math.atan(p.slope) : 0, s = Math.sin(pitch), c = Math.cos(pitch), n: Pt = p ? p.n : [0, -1];
  const Y: V3 = [n[0] * c, s, n[1] * c], Z: V3 = [-n[0] * s, c, -n[1] * s], h = scene.heightAt(x, z);
  return { o: [x, p ? heightOf(heights(p), x, z) : Number.isFinite(h) ? h : scene.height, z], X: cross(Y, Z), Y, Z, w: r.along[1] - r.along[0], h: (r.up[1] - r.up[0]) / c, pitch };
}
export const place = (f: Frame, x: number, y: number, z: number): V3 => add(add(add(f.o, f.X, x), f.Y, y), f.Z, z);
/** The hole in the ceiling reaches further than the window: upright below it, level above it, as far as the roof lets it. */
export function hole(scene: Scene, r: Rect, lining: Look["lining"]): [number, number] {
  const f = frameOf(scene, r), none: [number, number] = [-f.h / 2, f.h / 2];
  if (lining === "straight" || f.pitch < 0.17) return none;
  const wide: [number, number] = [none[0] - Math.min(0.35, ROOF * Math.tan(f.pitch)), none[1] + Math.min(0.35, ROOF / Math.tan(f.pitch))];
  return lies(scene, r.roof, wide.flatMap((y) => [-1, 1].map((a): Pt => { const p = place(f, a * f.w / 2, y, 0); return [p[0], p[2]]; }))) ? wide : none;
}
/** The room in whose ceiling, on this slope, all points lie. */
function lies(scene: Scene, roof: string, points: Pt[]): SceneRoom | undefined {
  const room = points.length ? roomAt(scene.rooms, ...points[0]) : undefined;
  return room && !room.outdoor && points.every(([x, z]) => roomAt(scene.rooms, x, z) === room && partAt(scene, room, x, z) === roof) ? room : undefined;
}
/** Id of the slope or dormer above a point, "" for the flat ceiling. */
function partAt(scene: Scene, room: SceneRoom, x: number, z: number) {
  const flat = room.height, sloped = scene.roofAt(x, z);
  if (sloped >= flat - 1e-6) return "";
  return scene.roofs.planes.find((p) => Math.abs(heightOf(heights(p), x, z) - sloped) < 1e-4)?.id ?? "dormer";
}
/** Points all over a window, `margin` metres larger. */
const spread = (r: Rect, margin = 0): Pt[] => [0, 0.25, 0.5, 0.75, 1].flatMap((a) => [0, 0.25, 0.5, 0.75, 1].map((b): Pt => {
  const [p, q, , t] = r.corners, m = (i: 0 | 1) => p[i] + (q[i] - p[i]) * grow(a, r.along, margin) + (t[i] - p[i]) * grow(b, r.up, margin);
  return [m(0), m(1)];
}));
const grow = (k: number, [a, b]: Pt, margin: number) => k + (k * 2 - 1) * margin / (b - a);
export const roomOfWindow = (scene: Scene, r: Rect) => roomAt(scene.rooms, (r.corners[0][0] + r.corners[2][0]) / 2, (r.corners[0][1] + r.corners[2][1]) / 2);

const apart = (a: Rect, b: Rect, margin: number) => a.roof !== b.roof || a.along[1] + margin <= b.along[0] || b.along[1] + margin <= a.along[0] || a.up[1] + margin <= b.up[0] || b.up[1] + margin <= a.up[0];
/** Errors are geometry that cannot be, warnings are for the planner. Nothing here says that a window may be built. */
export function check(scene: Scene, r: Rect): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [], f = frameOf(scene, r), m = modelOf(r.spec), others = skylights(scene).filter((o) => o.id !== r.id);
  if (!lies(scene, r.roof, spread(r))) errors.push(r.roof ? "Das Fenster liegt nicht vollständig in einer Dachfläche eines Raums." : "Das Fenster liegt nicht vollständig in der ebenen Decke eines Raums.");
  else if (!lies(scene, r.roof, spread(r, 0.1))) warnings.push("Weniger als 10 cm Abstand zum Rand der Dachfläche, zur Wand oder zu einer Gaube.");
  if (others.some((o) => !apart(o, r, 0))) errors.push("Das Fenster überschneidet ein anderes Dachfenster.");
  else if (others.some((o) => !apart(o, r, 0.1))) warnings.push("Weniger als 10 cm Abstand zum nächsten Dachfenster.");
  if (scene.posts.some((p) => spread(r).some(([x, z]) => inside(p, x, z)))) errors.push("Im Weg ist ein eingezeichneter Balken, eine Stütze oder ein Schacht.");
  if (!!m.flat !== !r.roof) errors.push(m.flat ? "Dieser Typ gehört in eine ebene Decke." : "Dieser Typ gehört in eine Dachschräge.");
  if (r.spec.extension === "vertical" && r.up[0] > 0.35) warnings.push("Für das senkrechte Element muss das Fenster am Kniestock beginnen.");
  if (r.roof && f.pitch < 15 * Math.PI / 180) warnings.push("Unter 15 Grad Neigung passen viele Dachfenster nicht. Herstellerangaben prüfen.");
  const { bottom, top } = edges(f), grip = m.hinge === "centre" || m.hinge === "high" ? top : bottom;
  if (m.hinge !== "none" && !m.motor && grip > 2.2) warnings.push(`Der Griff liegt ungefähr auf ${grip.toFixed(1).replace(".", ",")} m Höhe. Besser tiefer setzen oder elektrisch öffnen.`);
  return { errors, warnings };
}
const inside = (p: Piece, x: number, z: number) => {
  const c = Math.cos(p.angle), s = Math.sin(p.angle), u = (x - p.x) * c + (z - p.z) * s, v = (z - p.z) * c - (x - p.x) * s;
  return Math.abs(u) <= p.length / 2 && Math.abs(v) <= p.thickness / 2;
};
/** Heights above the floor. */
export const edges = (f: Frame) => ({ bottom: f.o[1] - Math.sin(f.pitch) * f.h / 2, top: f.o[1] + Math.sin(f.pitch) * f.h / 2 });

/** Sizes of the sashes of a window that is divided into several. */
export function units(r: Rect, f: Frame) {
  const cols = r.spec.cols ?? 1, rows = r.spec.rows ?? 1, gap = cols * rows > 1 ? r.spec.gap ?? 0.1 : 0, w = (f.w - gap * (cols - 1)) / cols, h = (f.h - gap * (rows - 1)) / rows;
  return Array.from({ length: cols * rows }, (_, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    return { x: -f.w / 2 + w / 2 + col * (w + gap), y: f.h / 2 - h / 2 - row * (h + gap), w, h,
      fixed: rows > 1 && (r.spec.extension === "below" && row === rows - 1 || r.spec.extension === "above" && row === 0) };
  });
}
export const FRAME = 0.06;
/** Area of the glass alone, in square metres. */
export const glassArea = (r: Rect, f: Frame) => units(r, f).reduce((s, u) => s + Math.max(0, u.w - 2 * FRAME) * Math.max(0, u.h - 2 * FRAME), 0);

/** The part of an open sash that swings into the room: a block for heads and furniture. */
export function swung(scene: Scene, r: Rect, open: number): Piece[] {
  const f = frameOf(scene, r), m = modelOf(r.spec);
  if (m.hinge !== "centre" && m.hinge !== "high" || open <= 0) return [];
  const a = m.max * open * Math.PI / 180;
  return units(r, f).filter((u) => !u.fixed).flatMap((u) => {
    const axis = u.y + (m.hinge === "high" ? u.h / 4 : 0), arm = u.y + u.h / 2 - axis;
    const ends = [place(f, u.x, axis, ROOF), place(f, u.x, axis + arm * Math.cos(a), ROOF - arm * Math.sin(a))];
    const low = Math.min(...ends.map((e) => e[1])), mid = add(ends[0], ends[1]).map((v) => v / 2) as V3;
    return [{ wall: r.id, x: mid[0], z: mid[2], from: 0, length: u.w, thickness: Math.max(0.1, Math.hypot(ends[0][0] - ends[1][0], ends[0][2] - ends[1][2])), y0: low, y1: low + 0.3, angle: Math.atan2(f.X[2], f.X[0]), rooms: ["", ""] as [string, string] }];
  });
}
/** How far a window opens before it hits furniture or a beam, from 0 to the wish. */
export function freeOpening(scene: Scene, r: Rect, items: Item[], wish: number): number {
  const hits = (open: number) => swung(scene, r, open).some((b) => scene.posts.some((p) => p.y1 > b.y0 && near(b, p.x, p.z, Math.hypot(p.length, p.thickness) / 2))
    || items.some((i) => { const s = toWorld(scene, i), k = KINDS[i.kind], lift = k.hangs ? scene.heightAt(s.x, s.z) : 0; return partsOf(scene, i.kind, s).some(([, x, y, z, , h]) => {
      const c = Math.cos(s.angle), n = Math.sin(s.angle);
      return lift + y + h > b.y0 && near(b, s.x + x * c - z * n, s.z + x * n + z * c, 0.15);
    }); }));
  for (let o = wish; o > 0.01; o -= 0.05) if (!hits(o)) return o;
  return 0;
}
const near = (p: Piece, x: number, z: number, margin: number) => inside({ ...p, length: p.length + 2 * margin, thickness: p.thickness + 2 * margin }, x, z);

/** A window of `w` x `h` metres whose middle is above a point of the ceiling. Snaps to 5 cm and to the edges of its neighbours. */
export function windowAt(scene: Scene, roof: string, x: number, z: number, w: number, h: number, more: Partial<RoofOpening> = {}): RoofOpening {
  const p = planeOf(scene, roof), s = scene.scale, cos = p ? Math.cos(Math.atan(p.slope)) : 1;
  const round = (v: number) => Math.round(v * 20) / 20;
  let along = p ? (x - p.x) * p.t[0] + (z - p.z) * p.t[1] : x + scene.origin[0] * s, up = (p ? (x - p.x) * p.n[0] + (z - p.z) * p.n[1] : z + scene.origin[1] * s) - h * cos / 2;
  [along, up] = [round(along), round(up)];
  for (const o of skylights(scene)) if (o.roof === roof && o.id !== more.id) {
    const mid = (o.along[0] + o.along[1]) / 2;
    if (Math.abs(o.up[0] - up) < 0.12) up = o.up[0];
    else if (Math.abs(mid - along) < 0.12) along = mid;
  }
  return { id: newId(), roof_id: roof, kind: "skylight", offset: along / s, width: w / s, start: up / s, depth: h * cos / s, height: 0, confidence: 0.5, model: p ? "pivot" : "flatfixed", source: "proposal", ...more };
}
export const rectIn = (scene: Scene, o: RoofOpening) => rectOf(o, scene.roofs.planes, scene.origin, scene.scale);

/** Windows let in light, so do panes in the walls. Seen from one room. */
export type Port = { id: string; room: string; f: Frame; depth: number; glass: number; light: number };
export function ports(scene: Scene, looks: Record<string, Look> = {}): Port[] {
  const roof = skylights(scene).flatMap((r): Port[] => {
    const room = roomOfWindow(scene, r), f = frameOf(scene, r);
    return room && !room.outdoor ? [{ id: r.id, room: room.id, f, depth: ROOF, glass: glassArea(r, f), light: transmission(looks[r.id] ?? DEFAULT_LOOK) }] : [];
  });
  const open = (id: string) => !scene.rooms.some((r) => r.id === id && !r.outdoor);
  return [...roof, ...scene.panes.flatMap((p): Port[] => {
    const [a, b] = p.rooms, side = open(b) && !open(a) ? 1 : open(a) && !open(b) ? -1 : 0;
    if (!side) return [];
    const c = Math.cos(p.angle), s = Math.sin(p.angle), w = p.length, h = p.y1 - p.y0;
    const Z: V3 = [s * side, 0, -c * side], Y: V3 = [0, 1, 0];
    return [{ id: p.wall, room: side === 1 ? a : b, f: { o: [p.x, (p.y0 + p.y1) / 2, p.z], X: cross(Y, Z), Y, Z, w, h, pitch: Math.PI / 2 }, depth: 0, glass: Math.max(0, w - 0.18) * Math.max(0, h - 0.12), light: 0.8 }];
  })];
}
/** Glass that lets light in, compared to the floor. */
export const glassShare = (room: SceneRoom, list: Port[]) => list.filter((p) => p.room === room.id).reduce((s, p) => s + p.glass * p.light, 0) / room.area;

/** Does the sun in this direction reach the point through the window? Obstacles outside are not known. */
export function sunThrough(p: Port, at: V3, sun: V3): boolean {
  const facing = dot(sun, p.f.Z), d = add(at, p.f.o, -1);
  if (facing <= 0.01 || sun[1] <= 0) return false;
  return (p.depth ? [0.001, p.depth] : [0]).every((z) => {
    const s = (z - dot(d, p.f.Z)) / facing, hit = add(d, sun, s);
    return s > 0 && Math.abs(dot(hit, p.f.X)) <= p.f.w / 2 - FRAME && Math.abs(dot(hit, p.f.Y)) <= p.f.h / 2 - FRAME;
  });
}
/** Light from an overcast sky on a level surface, as a share of what it gets outdoors. Without reflections, so real rooms are brighter.
 * shortcut: windows count for their own room only, trace rays through doors when the light of neighbouring rooms matters. */
export function skyShare(list: Port[], room: SceneRoom, at: V3): number {
  let sum = 0;
  for (const p of list) {
    if (p.room !== room.id || !p.light) continue;
    const { f } = p, dA = p.glass / 9;
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
      const d = add(place(f, a * f.w / 3, b * f.h / 3, p.depth), at, -1), r = Math.hypot(...d), up = d[1] / r, out = dot(d, f.Z) / r;
      if (up <= 0 || out <= 0 || ![0.2, 0.4, 0.6, 0.8].every((k) => inRoom(room, at[0] + d[0] * k, at[2] + d[2] * k))) continue;
      sum += (1 + 2 * up) / 3 * up * out / (r * r) * dA * p.light;
    }
  }
  return sum / (7 * Math.PI / 9);
}
const inRoom = (room: SceneRoom, x: number, z: number) => roomAt([room], x, z) === room;

export const GRID = 0.3;
export type Cell = { x: number; z: number; v: number };
/** A value for every spot of a room's floor. */
export function grid(room: SceneRoom, value: (x: number, z: number) => number): Cell[] {
  const xs = room.polygon.map((p) => p[0]), zs = room.polygon.map((p) => p[1]), out: Cell[] = [];
  for (let x = Math.min(...xs) + GRID / 2; x < Math.max(...xs); x += GRID) for (let z = Math.min(...zs) + GRID / 2; z < Math.max(...zs); z += GRID)
    if (inRoom(room, x, z)) out.push({ x, z, v: value(x, z) });
  return out;
}
/** Sky light at table height, for a room. */
export const skyGrid = (scene: Scene, room: SceneRoom, list: Port[]) => grid(room, (x, z) => scene.heightAt(x, z) > 0.85 ? skyShare(list, room, [x, 0.85, z]) : 0);

const AREA = 0.12;
/** Metres to either side of the best spot, nearest first. */
const SHIFTS = [0, ...Array.from({ length: 12 }, (_, i) => [(i + 1) * 0.25, (i + 1) * -0.25]).flat()];
const COUNT: Record<string, Pt> = { living: [94, 140], dining: [78, 140], kitchen: [78, 118], bathroom: [66, 98], office: [78, 140], bedroom: [78, 118], child: [78, 118], guest: [78, 118] };
/** Proposes skylights so that the glass reaches about an eighth of the floor, or exactly `count` of them. Placed above what the room is used for. */
export function suggest(scene: Scene, place: SceneRoom, items: Item[], count?: number, more: Partial<RoofOpening> = {}, size?: Pt): RoofOpening[] {
  const room = scene.rooms.find((r) => r.id === (place.part ?? place.id))!;
  if (room.outdoor) return [];
  const [w, h] = (size ?? COUNT[place.fn] ?? [78, 118]).map((v) => v / 100), each = (w - 2 * FRAME) * (h - 2 * FRAME) * 0.8;
  const missing = AREA * place.area - ports(scene).filter((p) => p.room === room.id).reduce((s, p) => s + p.glass * p.light, 0) * place.area / room.area;
  const n = Math.min(4, count ?? Math.ceil(missing / each - 0.2));
  if (n < 1) return [];
  const flat = !!MODELS[more.model ?? ""]?.flat, own = items.filter((i) => ["kitchen", "island", "dining", "desk", "sofa"].includes(i.kind)).map((i) => toWorld(scene, i)).filter((s) => inRoom(place, s.x, s.z));
  const focus: Pt = own.length ? [own.reduce((s, o) => s + o.x, 0) / own.length, own.reduce((s, o) => s + o.z, 0) / own.length] : place.centre;
  const tries = flat ? [{ roof: "", x: focus[0], z: focus[1], t: [1, 0] as Pt }] : scene.roofs.planes.flatMap((p) => {
    const cos = Math.cos(Math.atan(p.slope)), along = (focus[0] - p.x) * p.t[0] + (focus[1] - p.z) * p.t[1];
    // The upper edge at 2 m, so that one can look out while standing, or lower where the slope ends.
    return [2.05, 2.2, 1.9, 1.7, 2.4].map((top) => { const up = (top - p.knee) / p.slope - h * cos / 2; return { roof: p.id, x: p.x + p.t[0] * along + p.n[0] * up, z: p.z + p.t[1] * along + p.n[1] * up, t: p.t }; });
  });
  let best: RoofOpening[] = [], score = -Infinity;
  for (const t of tries) for (const shift of SHIFTS) {
    let now = scene, bad = 0;
    const list: RoofOpening[] = [];
    for (let i = 0; i < n; i++) {
      const at = shift + (i - (n - 1) / 2) * (w + 0.3), x = t.x + t.t[0] * at, z = t.z + t.t[1] * at;
      const o = windowAt(scene, t.roof, x, z, w, h, more), r = rectIn(scene, o)!;
      if (!inRoom(place, (r.corners[0][0] + r.corners[2][0]) / 2, (r.corners[0][1] + r.corners[2][1]) / 2)) continue;
      const c = check(now, r);
      if (c.errors.length) continue;
      bad += c.warnings.length;
      list.push(o);
      now = withWindows(now, [...now.roofs.openings.map((q) => q.spec), o]);
    }
    const v = list.length * 10 - bad - Math.abs(shift) * 0.5 - Math.hypot(t.x - focus[0], t.z - focus[1]) * 0.2;
    if (list.length && v > score) { best = list; score = v; }
  }
  return best;
}
/** Screens and desks that get direct sun, with the hours of the day on the 21st of the month. */
export function glare(scene: Scene, items: Item[], list: Port[], sun: (hour: number) => V3): { item: Item; hours: number }[] {
  return items.filter((i) => i.kind === "tv" || i.kind === "desk").flatMap((item) => {
    const s = toWorld(scene, item), room = roomAt(scene.rooms, s.x, s.z);
    let hours = 0;
    for (let h = 5; h < 22; h += 0.5) if (list.some((p) => p.room === room?.id && p.light > 0.1 && sunThrough(p, [s.x, 0.9, s.z], sun(h)))) hours += 0.5;
    return hours ? [{ item, hours }] : [];
  });
}

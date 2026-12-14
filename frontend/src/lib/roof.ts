import { area, contains, type Plan, type RoofOpening } from "./plan.ts";

export type Pt = [number, number];
/** The side where a*x + b*z + c is at least zero. */
export type Half = [number, number, number];
/** Everything in metres. `t` runs along the line of the knee wall, `n` away from it under the slope. */
export type Plane = { id: string; x: number; z: number; t: Pt; n: Pt; knee: number; slope: number; length: number };
export type Rect = { id: string; roof: string; kind: "skylight" | "dormer"; corners: Pt[]; sides: Half[]; height: number; /** Metres along the line of the roof and away from it. */ along: Pt; up: Pt; spec: RoofOpening };
export type Roofs = { planes: Plane[]; openings: Rect[] };
/** Part of a ceiling that lies in one plane: height = a*x + b*z + c. `id` is the slope or dormer, empty for the flat part. `under` is the slope that a dormer lifts. */
export type Cell = { id: string; polygon: Pt[]; f: Half; under?: Half };

export const heightOf = ([a, b, c]: Half, x: number, z: number) => a * x + b * z + c;
const minus = (p: Half, q: Half): Half => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const flip = (h: Half): Half => [-h[0], -h[1], -h[2]];
/** Rises inwards from the knee wall. */
export const heights = (p: Plane): Half => [p.slope * p.n[0], p.slope * p.n[1], p.knee - p.slope * (p.n[0] * p.x + p.n[1] * p.z)];

/** The part of a polygon on one side of a line. Concave polygons may come out with edges of no width, their area is right. */
export function clip(polygon: Pt[], h: Half): Pt[] {
  return polygon.flatMap((p, i) => {
    const q = polygon[(i + 1) % polygon.length], a = heightOf(h, ...p), b = heightOf(h, ...q);
    const cut: Pt[] = a * b < 0 ? [[p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]] : [];
    return a >= 0 ? [p, ...cut] : cut;
  });
}
const real = (p: Pt[]) => p.length > 2 && area(p) > 1e-4;
/** The line through two points, as the side to the right of it (y points down). */
export const lineOf = (p: Pt, q: Pt): Half => {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, a = -(q[1] - p[1]) / l, b = (q[0] - p[0]) / l;
  return [a, b, -a * p[0] - b * p[1]];
};

export function roofsOf(plan: Plan, [ox, oy]: Pt, s: number): Roofs {
  const planes = plan.roofs.map((r): Plane => {
    const l = Math.hypot(r.x2 - r.x1, r.y2 - r.y1) || 1, t: Pt = [(r.x2 - r.x1) / l, (r.y2 - r.y1) / l];
    return { id: r.id, x: (r.x1 - ox) * s, z: (r.y1 - oy) * s, t, n: [-t[1] * r.side, t[0] * r.side], knee: r.knee, slope: Math.tan(r.pitch * Math.PI / 180), length: l * s };
  });
  const openings = plan.roof_openings.flatMap((o): Rect[] => {
    const r = rectOf(o, planes, [ox, oy], s);
    return r ? [r] : [];
  });
  return { planes, openings };
}
/** The flat ceiling as a plane whose "up" is down in the plan, so that x and y of the plan are along and up. */
const FLAT = ([ox, oy]: Pt, s: number): Plane => ({ id: "", x: -ox * s, z: -oy * s, t: [1, 0], n: [0, 1], knee: 0, slope: 0, length: 0 });
export function rectOf(o: RoofOpening, planes: Plane[], origin: Pt, s: number): Rect | null {
  const p = o.roof_id ? planes.find((q) => q.id === o.roof_id) : FLAT(origin, s);
  if (!p) return null;
  const at = (along: number, up: number): Pt => [p.x + p.t[0] * along + p.n[0] * up, p.z + p.t[1] * along + p.n[1] * up];
  const a = (o.offset - o.width / 2) * s, b = (o.offset + o.width / 2) * s, c = o.start * s, d = (o.start + o.depth) * s;
  const corners = [at(a, c), at(b, c), at(b, d), at(a, d)];
  const sides = sidesOf(corners);
  return { id: o.id, roof: p.id, kind: o.kind, corners, sides, height: o.height, along: [a, b], up: [c, d], spec: o };
}

const within = (r: Rect, x: number, z: number) => r.sides.every((h) => heightOf(h, x, z) >= 0);
/** Height of the sloped ceiling above a point, infinite without a roof. */
export function roofAt({ planes, openings }: Roofs, x: number, z: number) {
  let h = Infinity;
  for (const p of planes) h = Math.min(h, heightOf(heights(p), x, z));
  for (const o of openings) if (o.kind === "dormer" && within(o, x, z)) h = Math.max(h, o.height);
  return Math.max(0, h);
}

/** Divides the ceiling of a room into flat parts. Every slope counts where it is the lowest, dormers lift it. */
export function ceilingCells(polygon: Pt[], height: number, { planes, openings }: Roofs): Cell[] {
  // The tiny step decides between two equal slopes.
  const all = [...planes.map((p) => ({ id: p.id, f: heights(p) })), { id: "", f: [0, 0, height] as Half }].map((p, i) => ({ ...p, f: [p.f[0], p.f[1], p.f[2] + i * 1e-7] as Half }));
  let cells: Cell[] = all.map((p) => ({ id: p.id, f: p.f, polygon: all.reduce((poly, q) => q === p ? poly : clip(poly, minus(q.f, p.f)), polygon) })).filter((c) => real(c.polygon));
  for (const d of openings) if (d.kind === "dormer") cells = cells.flatMap((c) => {
    if (!c.id || c.under) return [c];
    let inner = c.polygon;
    const out: Cell[] = [];
    for (const h of d.sides) {
      out.push({ ...c, polygon: clip(inner, flip(h)) });
      inner = clip(inner, h);
    }
    const f: Half = [0, 0, Math.min(d.height, height)];
    return [...out, { ...c, polygon: clip(inner, minus(c.f, f)) }, { id: d.id, f, under: c.f, polygon: clip(inner, minus(f, c.f)) }].filter((x) => real(x.polygon));
  });
  return cells;
}
/** What is left of a shape when rectangles are cut out of it. */
export const cutOut = (polygon: Pt[], rects: Half[][]): Pt[][] => rects.reduce<Pt[][]>((list, sides) => list.flatMap((p) => {
  const out: Pt[][] = [];
  let inner = p;
  for (const h of sides) { out.push(clip(inner, flip(h))); inner = clip(inner, h); }
  return out.filter(real);
}), [polygon]);
export const sidesOf = (corners: Pt[]): Half[] => {
  const mx = corners.reduce((n, c) => n + c[0], 0) / corners.length, mz = corners.reduce((n, c) => n + c[1], 0) / corners.length;
  return corners.map((q, i) => { const h = lineOf(q, corners[(i + 1) % corners.length]); return heightOf(h, mx, mz) < 0 ? flip(h) : h; });
};

/** The parts of a ceiling between two heights, as seen from above. */
export const between = (cells: Cell[], low: number, high: number) => cells
  .map((c) => clip(clip(c.polygon, minus(c.f, [0, 0, low])), minus([0, 0, high], c.f))).filter(real);
export const areaBetween = (cells: Cell[], low: number, high: number) => between(cells, low, high).reduce((s, p) => s + area(p), 0);
/** Living space by the German rules: full above 2 m, half above 1 m, a quarter outdoors. Not an official calculation. */
export const livingSpace = (r: { cells: Cell[]; outdoor: boolean; area: number }) =>
  r.outdoor ? r.area / 4 : areaBetween(r.cells, 2, Infinity) + areaBetween(r.cells, 1, 2) / 2;

/** Upright sides of the dormers inside a room, each as [from, to] with the height of the slope and of the dormer. */
export function cheeks(polygon: Pt[], cells: Cell[], { openings }: Roofs) {
  return cells.flatMap((c) => {
    const d = c.under && openings.find((o) => o.id === c.id);
    if (!d) return [];
    return c.polygon.flatMap((p, i) => {
      const q = c.polygon[(i + 1) % c.polygon.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.005) return [];
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, nx = (q[1] - p[1]) / l * 0.01, nz = -(q[0] - p[0]) / l * 0.01;
      // Only edges that lead out of the dormer but stay in the room.
      const out = [[mx + nx, mz + nz], [mx - nx, mz - nz]].some(([x, z]) => !within(d, x, z) && contains(polygon, x, z));
      const from = heightOf(c.under!, ...p), to = heightOf(c.under!, ...q), top = c.f[2];
      return out && Math.min(from, to) < top - 0.001 ? [{ p, q, from, to, top }] : [];
    });
  });
}

/** Where along a line from (x, z) in direction (ux, uz) the ceiling changes its slope. */
export function bends(roofs: Roofs, height: number, x: number, z: number, ux: number, uz: number): number[] {
  if (!roofs.planes.length) return [];
  const fs: Half[] = [...roofs.planes.map(heights), [0, 0, height]];
  for (const o of roofs.openings) if (o.kind === "dormer") fs.push([0, 0, o.height]);
  const lines = [...fs.flatMap((f, i) => fs.slice(i + 1).map((g) => minus(f, g))), ...roofs.openings.filter((o) => o.kind === "dormer").flatMap((o) => o.sides)];
  return lines.flatMap((h) => { const k = h[0] * ux + h[1] * uz; return Math.abs(k) < 1e-9 ? [] : [-heightOf(h, x, z) / k]; });
}

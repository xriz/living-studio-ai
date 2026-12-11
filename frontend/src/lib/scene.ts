import { area, contains, type Plan } from "./plan.ts";

export const OUTSIDE = "outside";
// Plans do not show heights, so these are assumptions.
const DOOR_TOP = 2.1, SILL = 0.9, WINDOW_TOP = 2.2, RAILING = 1;

/** Upright box. `rooms` names the room in front of the +z and the -z face. x and z are the centre, in metres. `from` is its start along the wall. */
export type Piece = { wall: string; x: number; z: number; from: number; length: number; y0: number; y1: number; thickness: number; angle: number; rooms: [string, string] };
export type SceneRoom = { id: string; name: string; polygon: [number, number][]; area: number; centre: [number, number]; fn: string; outdoor: boolean };
export type SceneOpening = { kind: string; x: number; z: number; width: number; thickness: number; angle: number };
/** The leaf's local +x points from the hinge to the handle. */
export type Door = { frame: Piece; leaf: Piece };
/** `solid` is everything that stops a visitor. */
export type Scene = { pieces: Piece[]; panes: Piece[]; doors: Door[]; openings: SceneOpening[]; solid: Piece[]; origin: [number, number]; scale: number; rooms: SceneRoom[]; height: number; size: number };

/** Face key used to store one colour per wall and room. */
export const faceKey = (wall: string, room: string) => `${wall}:${room}`;
export const wallsOf = (scene: Scene, room: string) => [...new Set(scene.pieces.filter((p) => p.rooms.includes(room)).map((p) => p.wall))];
export const roomAt = (rooms: SceneRoom[], x: number, z: number) => rooms.find((r) => contains(r.polygon, x, z));

/** The point farthest from all edges. Unlike the average of the corners it is inside L-shaped rooms too. */
function innerPoint(p: [number, number][]): [number, number] {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  let best = -1, at = p[0];
  for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
    const x = x0 + (w * i) / 24, y = y0 + (h * j) / 24;
    if (!contains(p, x, y)) continue;
    const d = Math.min(...p.map(([ax, ay], k) => {
      const [bx, by] = p[(k + 1) % p.length], l = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l));
      return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
    }));
    if (d > best) { best = d; at = [x, y]; }
  }
  return at;
}

export function buildScene(plan: Plan): Scene {
  const s = plan.m_per_pt;
  if (!s) throw new Error("Der Grundriss hat keinen Maßstab");
  const all = [...plan.walls.flatMap((w) => [[w.x1, w.y1], [w.x2, w.y2]]), ...plan.rooms.flatMap((r) => r.polygon)];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const ox = (Math.min(...xs) + Math.max(...xs)) / 2, oy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const height = plan.ceiling_height;

  const rooms: SceneRoom[] = plan.rooms.map((r) => {
    const polygon = r.polygon.map(([x, y]): [number, number] => [(x - ox) * s, (y - oy) * s]);
    return { id: r.id, name: r.name, polygon, area: area(polygon), centre: innerPoint(polygon), fn: r.function, outdoor: r.function === "balcony" || r.function === "terrace" };
  });
  const walls = plan.walls.map((w) => {
    const x = (w.x1 - ox) * s, z = (w.y1 - oy) * s, dx = (w.x2 - w.x1) * s, dz = (w.y2 - w.y1) * s;
    const length = Math.hypot(dx, dz);
    return { id: w.id, x, z, length, ux: dx / length, uz: dz / length, thickness: w.thickness * s };
  }).filter((w) => w.length > 0);

  const open = (id: string) => id === OUTSIDE || rooms.some((r) => r.id === id && r.outdoor);
  const pieces: Piece[] = [], panes: Piece[] = [], doors: Door[] = [], openings: SceneOpening[] = [], closed: Piece[] = [];
  walls.forEach((w, i) => {
    const gaps = plan.openings.filter((o) => o.wall_id === w.id)
      .map((o) => ({ kind: o.kind, hinge: o.hinge, swing: o.swing, a: (o.offset - o.width / 2) * s, b: (o.offset + o.width / 2) * s }));
    const at = (t: number) => ({ x: w.x + w.ux * t, z: w.z + w.uz * t });
    const facing = (t: number, side: number) => {
      const { x, z } = at(t), probe = (w.thickness / 2 + 0.05) * side;
      return roomAt(rooms, x - w.uz * probe, z + w.ux * probe)?.id ?? OUTSIDE;
    };
    // Cut where other walls meet this one, so that every piece faces one room only.
    const cuts = walls.flatMap((o) => {
      const det = w.ux * o.uz - w.uz * o.ux;
      if (o === w || Math.abs(det) < 1e-6) return [];
      const px = o.x - w.x, pz = o.z - w.z;
      const t = (px * o.uz - pz * o.ux) / det, u = (px * w.uz - pz * w.ux) / det;
      return u > -w.thickness && u < o.length + w.thickness ? [t] : [];
    });
    // Overlapping corners get slightly different sizes, otherwise their faces flicker.
    const eps = 0.0005 * (i % 20 + 1), end = w.thickness / 2 - eps, top = height - eps;
    const marks = [...cuts, ...gaps.flatMap((g) => [g.a, g.b])].filter((t) => t > 0.01 && t < w.length - 0.01);
    const stops = [-end, ...marks.sort((a, b) => a - b), w.length + end];
    const angle = Math.atan2(w.uz, w.ux);
    for (let k = 0; k + 1 < stops.length; k++) {
      const a = stops[k], b = stops[k + 1], mid = (a + b) / 2;
      if (b - a < 0.005) continue;
      const sides: [string, string] = [facing(mid, 1), facing(mid, -1)];
      const railing = sides.every(open) && sides.some((r) => r !== OUTSIDE);
      const add = (list: Piece[], y0: number, y1: number, thickness = w.thickness) => {
        if (y1 > y0) list.push({ wall: w.id, ...at(mid), from: a, length: b - a, y0, y1, thickness, angle, rooms: sides });
      };
      const gap = gaps.find((g) => mid > g.a && mid < g.b);
      if (railing) { if (!gap || gap.kind === "window") add(pieces, 0, Math.min(RAILING, top)); }
      else if (!gap) add(pieces, 0, top);
      else if (gap.kind === "window") {
        add(pieces, 0, SILL);
        add(pieces, WINDOW_TOP, top);
        add(panes, SILL, Math.min(WINDOW_TOP, top), 0.02);
      } else add(pieces, DOOR_TOP, top);
    }
    for (const g of gaps) {
      const mid = (g.a + g.b) / 2, width = g.b - g.a, length = width - 0.08, sides: [string, string] = [facing(mid, 1), facing(mid, -1)];
      openings.push({ kind: g.kind, ...at(mid), width, thickness: w.thickness, angle });
      if (g.kind !== "door" || length <= 0 || sides.every(open)) continue;
      const base = { wall: w.id, from: g.a, y0: 0, y1: Math.min(DOOR_TOP, top), rooms: sides };
      const frame = { ...base, ...at(mid), length: width, thickness: w.thickness + 0.03, angle };
      // Doors to the outside are shut, so that nobody walks out of the flat. All others stand open.
      const shut = sides.includes(OUTSIDE), dir = g.hinge === "start" ? 1 : -1;
      const hinge = at(dir === 1 ? g.a + 0.04 : g.b - 0.04), out = w.thickness / 2 + length / 2;
      const leaf = { ...base, length, thickness: 0.04, ...shut
        ? { ...at(mid), angle: dir === 1 ? angle : angle + Math.PI }
        : { x: hinge.x - w.uz * g.swing * out, z: hinge.z + w.ux * g.swing * out, angle: angle + g.swing * Math.PI / 2 } };
      doors.push({ frame, leaf });
      if (shut) closed.push(leaf);
    }
  });
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * s;
  return { pieces, panes, doors, openings, solid: [...pieces, ...closed], origin: [ox, oy], scale: s, rooms, height, size };
}

/** Moves a person (a circle) by dx, dz and slides along walls. */
export function walk(pieces: Piece[], x: number, z: number, dx: number, dz: number, radius = 0.25): [number, number] {
  const n = Math.ceil(Math.hypot(dx, dz) / 0.05);
  for (let i = 0; i < n; i++) {
    x += dx / n;
    z += dz / n;
    for (const p of pieces) {
      if (p.y0 > 1.8) continue;
      const c = Math.cos(p.angle), s = Math.sin(p.angle);
      const u = (x - p.x) * c + (z - p.z) * s, v = (z - p.z) * c - (x - p.x) * s;
      const du = u - Math.max(-p.length / 2, Math.min(p.length / 2, u)), dv = v - Math.max(-p.thickness / 2, Math.min(p.thickness / 2, v));
      const d = Math.hypot(du, dv);
      if (d >= radius) continue;
      const [pu, pv] = d > 1e-9 ? [du * (radius / d - 1), dv * (radius / d - 1)] : [0, (v < 0 ? -1 : 1) * (p.thickness / 2 + radius) - v];
      x += pu * c - pv * s;
      z += pu * s + pv * c;
    }
  }
  return [x, z];
}

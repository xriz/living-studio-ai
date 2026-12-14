import { area, contains, type Plan } from "./plan.ts";
import { bends, ceilingCells, roofAt, roofsOf, type Cell, type Roofs } from "./roof.ts";

export const OUTSIDE = "outside";
// Plans do not show heights, so these are assumptions.
const DOOR_TOP = 2.1, SILL = 0.9, LOW_SILL = 0.2, WINDOW_TOP = 2.2, RAILING = 1;

/** Upright box. `rooms` names the room in front of the +z and the -z face. x and z are the centre, in metres. `from` is its start along the wall. */
export type Piece = { wall: string; x: number; z: number; from: number; length: number; y0: number; y1: number; thickness: number; angle: number; rooms: [string, string] };
export type SceneRoom = { id: string; name: string; polygon: [number, number][]; area: number; centre: [number, number]; fn: string; outdoor: boolean; height: number; cells: Cell[];
  /** Zones only: the room they belong to, and which edges are no walls. */ part?: string; virtual?: boolean[] };
export type SceneOpening = { kind: string; x: number; z: number; width: number; thickness: number; angle: number };
/** The leaf's local +x points from the hinge to the handle. */
export type Door = { frame: Piece; leaf: Piece };
/** `solid` is everything that stops a visitor. */
export type Scene = { pieces: Piece[]; panes: Piece[]; doors: Door[]; openings: SceneOpening[]; solid: Piece[]; origin: [number, number]; scale: number; rooms: SceneRoom[]; height: number; size: number;
  zones: SceneRoom[]; /** Columns, shafts and beams. */ posts: Piece[]; /** Windows and doors the roof leaves no full height for. */ cramped: number; roofs: Roofs; sloped: boolean;
  /** Height of the roof above a point, infinite without one. */ roofAt: (x: number, z: number) => number; /** Height of the ceiling. */ heightAt: (x: number, z: number) => number };

/** Face key used to store one colour per wall and room. */
export const faceKey = (wall: string, room: string) => `${wall}:${room}`;
export const wallsOf = (scene: Scene, room: string) => [...new Set(scene.pieces.filter((p) => p.rooms.includes(room)).map((p) => p.wall))];
export const roomAt = (rooms: SceneRoom[], x: number, z: number) => rooms.find((r) => contains(r.polygon, x, z));

function edgeDistance([ax, ay]: [number, number], [bx, by]: [number, number], x: number, y: number) {
  const l = (bx - ax) ** 2 + (by - ay) ** 2 || 1, t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
}
export const wallDistance = (p: [number, number][], x: number, y: number) => Math.min(...p.map((a, k) => edgeDistance(a, p[(k + 1) % p.length], x, y)));

/** The point farthest from all edges. Unlike the average of the corners it is inside L-shaped rooms too. */
function innerPoint(p: [number, number][]): [number, number] {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  let best = -1, at = p[0];
  for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
    const x = x0 + (w * i) / 24, y = y0 + (h * j) / 24;
    if (!contains(p, x, y)) continue;
    const d = wallDistance(p, x, y);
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

  const roofs = roofsOf(plan, [ox, oy], s), sloped = roofs.planes.length > 0;

  const place = (r: { id: string; name: string; function: string; polygon: [number, number][] }, top: number): SceneRoom => {
    const polygon = r.polygon.map(([x, y]): [number, number] => [(x - ox) * s, (y - oy) * s]);
    const outdoor = r.function === "balcony" || r.function === "terrace";
    return { id: r.id, name: r.name, polygon, area: area(polygon), centre: innerPoint(polygon), fn: r.function, outdoor, height: top, cells: ceilingCells(polygon, top, outdoor ? { planes: [], openings: [] } : roofs) };
  };
  const rooms = plan.rooms.map((r) => place(r, r.ceiling_height ?? height));
  const zones = plan.zones.flatMap((z): SceneRoom[] => {
    const room = rooms.find((r) => r.id === z.room_id);
    if (!room) return [];
    const it = place(z, room.height);
    return [{ ...it, part: room.id, virtual: it.polygon.map((p, i) => {
      const q = it.polygon[(i + 1) % it.polygon.length], x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
      return room.polygon.every((a, k) => edgeDistance(a, room.polygon[(k + 1) % room.polygon.length], x, y) > 0.02);
    }) }];
  });
  const walls = plan.walls.map((w) => {
    const x = (w.x1 - ox) * s, z = (w.y1 - oy) * s, dx = (w.x2 - w.x1) * s, dz = (w.y2 - w.y1) * s;
    const length = Math.hypot(dx, dz);
    return { id: w.id, x, z, length, ux: dx / length, uz: dz / length, thickness: w.thickness * s };
  }).filter((w) => w.length > 0);

  const open = (id: string) => id === OUTSIDE || rooms.some((r) => r.id === id && r.outdoor);
  // A wall is as high as the higher one of its rooms.
  const topOf = (sides: string[]) => { const own = rooms.filter((r) => !r.outdoor && sides.includes(r.id)).map((r) => r.height); return own.length ? Math.max(...own) : height; };
  const pieces: Piece[] = [], panes: Piece[] = [], doors: Door[] = [], openings: SceneOpening[] = [], closed: Piece[] = [];
  let cramped = 0;
  walls.forEach((w, i) => {
    const gaps = plan.openings.filter((o) => o.wall_id === w.id)
      .map((o) => ({ kind: o.kind, hinge: o.hinge, swing: o.swing, sill: SILL, a: (o.offset - o.width / 2) * s, b: (o.offset + o.width / 2) * s }));
    // A skylight with an upright part goes on as a window in the knee wall below it.
    for (const o of roofs.openings) if (o.spec.extension === "vertical") {
      const p = roofs.planes.find((q) => q.id === o.roof), [ax, az] = o.corners[0], [bx, bz] = o.corners[1];
      if (!p || Math.abs(p.t[0] * w.ux + p.t[1] * w.uz) < 0.999 || Math.abs((p.x - w.x) * w.uz - (p.z - w.z) * w.ux) > 0.6) continue;
      const [a, b] = [[ax, az], [bx, bz]].map(([x, z]) => (x - w.x) * w.ux + (z - w.z) * w.uz).sort((m, n) => m - n);
      if (a > 0 && b < w.length) gaps.push({ kind: "window", hinge: "start", swing: 1, sill: LOW_SILL, a, b });
    }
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
    const eps = 0.0005 * (i % 20 + 1), end = w.thickness / 2 - eps;
    const marks = [...cuts, ...gaps.flatMap((g) => [g.a, g.b]), ...bends(roofs, height, w.x, w.z, w.ux, w.uz)].filter((t) => t > 0.01 && t < w.length - 0.01);
    const stops = [-end, ...marks.sort((a, b) => a - b), w.length + end];
    const angle = Math.atan2(w.uz, w.ux);
    for (let k = 0; k + 1 < stops.length; k++) {
      const a = stops[k], b = stops[k + 1], mid = (a + b) / 2;
      if (b - a < 0.005) continue;
      const sides: [string, string] = [facing(mid, 1), facing(mid, -1)];
      const top = topOf(sides) - eps;
      const railing = sides.every(open) && sides.some((r) => r !== OUTSIDE);
      const add = (list: Piece[], y0: number, y1: number, thickness = w.thickness) => {
        if (y1 > y0) list.push({ wall: w.id, ...at(mid), from: a, length: b - a, y0, y1, thickness, angle, rooms: sides });
      };
      const gap = gaps.find((g) => mid > g.a && mid < g.b);
      if (railing) { if (!gap || gap.kind === "window") add(pieces, 0, Math.min(RAILING, top)); }
      else if (!gap) add(pieces, 0, top);
      else if (gap.kind === "window") {
        // Below a low roof a window gets lower, and where nothing is left of it the wall stays shut.
        const pane = Math.min(WINDOW_TOP, top, ...[gap.a, mid, gap.b].map((t) => roofAt(roofs, at(t).x, at(t).z)));
        if (pane < gap.sill + 0.2) add(pieces, 0, top);
        else {
          add(pieces, 0, gap.sill);
          add(pieces, pane, top);
          add(panes, gap.sill, pane, 0.02);
        }
      } else add(pieces, DOOR_TOP, top);
    }
    for (const g of gaps) {
      const mid = (g.a + g.b) / 2, width = g.b - g.a, length = width - 0.08, sides: [string, string] = [facing(mid, 1), facing(mid, -1)];
      const top = topOf(sides) - eps;
      const under = sides.every(open) ? Infinity : Math.min(...[g.a, mid, g.b].map((t) => roofAt(roofs, at(t).x, at(t).z)));
      if (g.sill === SILL && under < (g.kind === "window" ? WINDOW_TOP : DOOR_TOP)) cramped++;
      openings.push({ kind: g.kind, ...at(mid), width, thickness: w.thickness, angle });
      if (g.kind !== "door" || length <= 0 || sides.every(open)) continue;
      const base = { wall: w.id, from: g.a, y0: 0, y1: Math.min(DOOR_TOP, top, Math.max(0.5, under)), rooms: sides };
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
  const posts = plan.fixtures.filter((f) => ["column", "shaft", "beam"].includes(f.kind)).map((f): Piece => {
    const x = (f.x + f.width / 2 - ox) * s, z = (f.y + f.height / 2 - oy) * s, room = roomAt(rooms, x, z), id = room?.id ?? OUTSIDE;
    return { wall: f.id, x, z, from: 0, length: f.width * s, thickness: f.height * s, y0: f.kind === "beam" ? f.bottom ?? 2.2 : 0, y1: (room?.height ?? height) - 0.0007, angle: 0, rooms: [id, id] };
  }).filter((p) => p.y1 > p.y0);
  const roof = (x: number, z: number) => roofAt(roofs, x, z);
  return {
    pieces, panes, doors, openings, solid: [...pieces, ...closed, ...posts], origin: [ox, oy], scale: s, rooms, height, size, zones, posts, cramped, roofs, sloped, roofAt: roof,
    heightAt: (x, z) => { const r = roomAt(rooms, x, z); return r?.outdoor ? Infinity : Math.min(r?.height ?? height, sloped ? roof(x, z) : Infinity); },
  };
}

/** Area of one side of an upright box, below a sloped roof less than its full height. */
export function faceArea(scene: Scene, p: Piece) {
  const at = (k: number) => Math.max(0, Math.min(p.y1, scene.roofAt(p.x + Math.cos(p.angle) * p.length * k, p.z + Math.sin(p.angle) * p.length * k)) - p.y0);
  return p.length * (at(-0.499) + at(0.499)) / 2;
}

/** Moves a person (a circle) by dx, dz and slides along walls. `room` tells where there is headroom: who has it keeps it. */
export function walk(pieces: Piece[], x: number, z: number, dx: number, dz: number, radius = 0.25, room?: (x: number, z: number) => boolean): [number, number] {
  const n = Math.ceil(Math.hypot(dx, dz) / 0.05);
  for (let i = 0; i < n; i++) {
    const px = x, pz = z;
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
    if (room && !room(x, z) && room(px, pz)) [x, z] = room(x, pz) ? [x, pz] : room(px, z) ? [px, z] : [px, pz];
  }
  return [x, z];
}

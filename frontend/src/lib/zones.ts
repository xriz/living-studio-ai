import { area, centre, contains, newId, type Plan, type Room, type Zone } from "./plan.ts";
import { clip, lineOf, type Pt } from "./roof.ts";

type Use = "living" | "dining" | "kitchen" | "office" | "bedroom" | "hall";
const WORDS: [Use, RegExp, string, number][] = [
  // function, how plans call it, name of the zone, share of the area
  ["living", /wohn|living|lounge|loft/i, "Wohnen", 2], ["dining", /ess(en|platz|zimmer|bereich)|dining/i, "Essen", 1], ["kitchen", /k[üu]che|kochen|kitchen/i, "Küche", 1],
  ["office", /arbeit|b[üu]ro|office|study/i, "Arbeiten", 0.8], ["bedroom", /schlaf|bedroom/i, "Schlafen", 1.5], ["hall", /eingang|diele|flur|entr/i, "Eingang", 0.5],
];
const zone = (room: Room, use: Use, polygon: Pt[]): Zone =>
  ({ id: newId(), room_id: room.id, name: WORDS.find((w) => w[0] === use)![2], function: use, polygon, confidence: 0.5 });

/** Which uses the name of a room mentions. */
export function usesOf(name: string): Use[] {
  if (/open.?plan|wohnlandschaft|\bloft\b/i.test(name)) return ["kitchen", "dining", "living"];
  return WORDS.filter((w) => w[1].test(name)).map((w) => w[0]);
}

/** Cuts a room into the shares of its uses, across its long side. */
function strips(room: Room, uses: Use[], from: Pt | null): Zone[] {
  const poly = room.polygon;
  // The longest wall gives the direction, so that turned rooms are cut square too.
  const edge = poly.map((p, i): [Pt, Pt] => [p, poly[(i + 1) % poly.length]]).sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]))[0];
  const l = Math.hypot(edge[1][0] - edge[0][0], edge[1][1] - edge[0][1]);
  let d: Pt = [(edge[1][0] - edge[0][0]) / l, (edge[1][1] - edge[0][1]) / l];
  const on = ([x, y]: Pt) => x * d[0] + y * d[1];
  const width = () => Math.max(...poly.map(on)) - Math.min(...poly.map(on));
  const w = width();
  d = [-d[1], d[0]];
  if (width() < w) d = [d[1], -d[0]];
  if (from && on(from) > (Math.max(...poly.map(on)) + Math.min(...poly.map(on))) / 2) d = [-d[0], -d[1]];
  const lo = Math.min(...poly.map(on)), hi = Math.max(...poly.map(on)), full = area(poly);
  const weight = (u: Use) => WORDS.find((x) => x[0] === u)![3], sum = uses.reduce((s, u) => s + weight(u), 0);
  /** The place where the given share of the area lies behind. */
  const at = (share: number) => {
    let a = lo, b = hi;
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2;
      if (area(clip(poly, [-d[0], -d[1], m])) < share * full) a = m; else b = m;
    }
    return (a + b) / 2;
  };
  let done = 0;
  return uses.map((u, i) => {
    const a = i ? at(done / sum) : lo;
    done += weight(u);
    const b = i < uses.length - 1 ? at(done / sum) : hi;
    return zone(room, u, clip(clip(poly, [d[0], d[1], -a]), [-d[0], -d[1], b]));
  });
}

/** Proposes uses for an open room, from its labels in the plan or from its name. Empty if it only has one. */
export function proposeZones(plan: Plan, room: Room): Zone[] {
  const s = plan.m_per_pt ?? 0.0353, labels = (room.labels ?? []).filter((l) => WORDS.some((w) => w[0] === l.function));
  const apart = labels.every((a, i) => labels.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.y - b.y) * s > 1.2));
  // Labels that stand apart show where each use belongs: every place goes to the nearest one.
  if (labels.length > 1 && apart) return labels.map((l) => zone(room, l.function as Use, labels.reduce((p, o) => o === l ? p : clip(p,
    [2 * (l.x - o.x), 2 * (l.y - o.y), o.x ** 2 + o.y ** 2 - l.x ** 2 - l.y ** 2]), room.polygon as Pt[]))).filter((z) => z.polygon.length > 2);
  const order: Use[] = ["kitchen", "hall", "dining", "office", "living", "bedroom"], uses = order.filter((u) => usesOf(room.name).includes(u));
  if (uses.length < 2) return [];
  // The kitchen goes to its pipes. Without any in the plan it goes away from the windows.
  const pipes = plan.fixtures.filter((f) => f.kind === "kitchen" || f.kind === "sanitary").map((f): Pt => [f.x + f.width / 2, f.y + f.height / 2]).find((p) => contains(room.polygon, ...p));
  if (pipes) return strips(room, uses, pipes);
  const glass = plan.openings.filter((o) => o.kind === "window").flatMap((o): [Pt, number][] => {
    const w = plan.walls.find((x) => x.id === o.wall_id);
    if (!w) return [];
    const l = Math.hypot(w.x2 - w.x1, w.y2 - w.y1), ux = (w.x2 - w.x1) / l, uy = (w.y2 - w.y1) / l, p: Pt = [w.x1 + ux * o.offset, w.y1 + uy * o.offset];
    return [1, -1].some((k) => contains(room.polygon, p[0] - uy * k * (w.thickness / 2 + 0.1 / s), p[1] + ux * k * (w.thickness / 2 + 0.1 / s))) ? [[p, o.width]] : [];
  });
  const total = glass.reduce((n, g) => n + g[1], 0), [cx, cy] = centre(room.polygon);
  return strips(room, uses, total ? [2 * cx - glass.reduce((n, g) => n + g[0][0] * g[1], 0) / total, 2 * cy - glass.reduce((n, g) => n + g[0][1] * g[1], 0) / total] : null);
}
/** For a fresh analysis: all rooms at once. */
export const withZones = (plan: Plan): Plan => ({ ...plan, zones: plan.rooms.flatMap((r) => proposeZones(plan, r)) });

/** Splits a room or one of its zones along the line through two points. */
export function splitAt(plan: Plan, p: Pt, q: Pt): Plan | null {
  const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], room = plan.rooms.find((r) => contains(r.polygon, ...mid));
  if (!room) return null;
  const old = plan.zones.find((z) => z.room_id === room.id && contains(z.polygon, ...mid)), h = lineOf(p, q);
  const from = old ?? { id: newId(), room_id: room.id, name: room.name, function: room.function, polygon: room.polygon, confidence: 1 };
  const parts = [clip(from.polygon, h), clip(from.polygon, [-h[0], -h[1], -h[2]])];
  if (parts.some((x) => x.length < 3 || area(x) < 1e-6)) return null;
  return { ...plan, zones: [...plan.zones.filter((z) => z !== old), { ...from, polygon: parts[0], confidence: 1 }, { ...from, id: newId(), name: `${from.name} 2`.slice(0, 80), polygon: parts[1], confidence: 1 }] };
}

const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The closest point on the outline of a polygon. */
export function onEdge(polygon: Pt[], p: Pt): Pt {
  return polygon.map((a, i): Pt => {
    const b = polygon[(i + 1) % polygon.length], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l));
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }).sort((a, b) => near(a, p) - near(b, p))[0];
}
/** Corners of a zone that are not corners of its room: these can be moved. */
export const movable = (room: Room, z: Zone) => z.polygon.map((p, i) => ({ p, i })).filter(({ p }) => room.polygon.every((q) => near(p, q) > 0.01));
/** Moves a corner of a zone together with the same corner of its neighbours. Corners on a wall stay on the wall. */
export function moveCorner(plan: Plan, id: string, index: number, to: Pt): Plan {
  const z = plan.zones.find((x) => x.id === id)!, room = plan.rooms.find((r) => r.id === z.room_id)!, from = z.polygon[index];
  const bound = near(onEdge(room.polygon, from), from) < 0.01 || !contains(room.polygon, ...to), p = bound ? onEdge(room.polygon, to) : to;
  return { ...plan, zones: plan.zones.map((x) => x.room_id !== room.id ? x : { ...x, polygon: x.polygon.map((q) => near(q, from) < 0.01 ? p : q) }) };
}
/** Zones only make sense in the room they were made for. */
export function pruneZones(before: Plan, after: Plan): Plan {
  if (before.rooms === after.rooms) return after;
  const same = (id: string) => { const a = before.rooms.find((r) => r.id === id), b = after.rooms.find((r) => r.id === id); return !!a && !!b && JSON.stringify(a.polygon) === JSON.stringify(b.polygon); };
  return { ...after, zones: after.zones.filter((z) => same(z.room_id)) };
}

/** A new analysis invents new ids. Rooms and walls that are still at the same place keep the old ones, and with them their design. */
export function keepIds(old: Plan | null, plan: Plan): Plan {
  if (!old || old.page !== plan.page) return plan;
  const ids = new Map<string, string>(), reach = plan.width * 0.005;
  for (const w of plan.walls) {
    const o = old.walls.find((o) => ![...ids.values()].includes(o.id) && near([o.x1, o.y1], [w.x1, w.y1]) < reach && near([o.x2, o.y2], [w.x2, w.y2]) < reach);
    if (o) ids.set(w.id, o.id);
  }
  for (const r of plan.rooms) {
    const o = old.rooms.find((o) => ![...ids.values()].includes(o.id) && contains(r.polygon, ...centre(o.polygon)) && contains(o.polygon, ...centre(r.polygon)));
    if (o) ids.set(r.id, o.id);
  }
  const to = (id: string) => ids.get(id) ?? id;
  return {
    ...plan, walls: plan.walls.map((w) => ({ ...w, id: to(w.id) })), rooms: plan.rooms.map((r) => ({ ...r, id: to(r.id) })),
    openings: plan.openings.map((o) => ({ ...o, wall_id: to(o.wall_id) })), zones: plan.zones.map((z) => ({ ...z, room_id: to(z.room_id) })),
    // The PDF says nothing about these, the user drew them.
    roofs: old.roofs, roof_openings: old.roof_openings, fixtures: old.fixtures,
  };
}

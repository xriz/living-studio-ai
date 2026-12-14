import { DEFAULT_WALL, defaultFloor, HEX, type Design } from "./design.ts";
import { furnish, styled, toWorld } from "./furniture.ts";
import { area as shape, contains, type RoofOpening } from "./plan.ts";
import { areaBetween } from "./roof.ts";
import { check, DEFAULT_LOOK, FRAMES, INNER, mergeWindows, MODELS, OUTER, rectIn, roomOfWindow, skylights, suggest, withWindows, type Look } from "./skylight.ts";
import { faceKey, wallsOf, type Scene, type SceneRoom } from "./scene.ts";

/** Answer of the backend. `room` counts from 1, null leaves things as they are. */
export type Proposal = {
  title: string; explanation: string; style: string | null;
  rooms: { room: number; wall: string | null; floor: string | null; furniture: string[] | null; windows?: WindowChange | null }[];
  /** -1 leaves the time as it is. */ hour?: number;
};
/** Empty text and -1 leave things as they are. `open` and `closed` in percent. */
export type WindowChange = { add: number; remove: boolean; larger: boolean; model: string; change_model: boolean; panes: number; frame: string; inner: string; outer: string; open: number; closed: number };

const itemsIn = (scene: Scene, design: Design, room: SceneRoom) =>
  design.items.filter((i) => { const { x, z } = toWorld(scene, i); return contains(room.polygon, x, z); });
/** Rooms, each followed by its zones. */
const places = (scene: Scene) => scene.rooms.flatMap((r) => [r, ...scene.zones.filter((z) => z.part === r.id)]);
/** Skylights above a room or zone. */
const windowsIn = (scene: Scene, r: SceneRoom) => skylights(scene).filter((w) => (r.part ? contains(r.polygon, (w.corners[0][0] + w.corners[2][0]) / 2, (w.corners[0][1] + w.corners[2][1]) / 2) : roomOfWindow(scene, w)?.id === r.id));
const zoned = (scene: Scene, r: SceneRoom) => scene.zones.some((z) => z.part === r.id);

/** Everything that is sent to the AI. */
export const request = (scene: Scene, design: Design, wish: string) => ({
  wish, style: design.style ?? null,
  rooms: places(scene).map((r, _, all) => ({
    part_of: r.part ? all.findIndex((o) => o.id === r.part) + 1 : null, low: Math.round(areaBetween(r.cells, 0, 2) * 10) / 10,
    slopes: Math.round(r.cells.filter((c) => c.id && !c.under).reduce((s, c) => s + shape(c.polygon), 0) * 10) / 10, skylights: windowsIn(scene, r).length,
    name: r.name, function: r.fn, area: Math.round(r.area * 10) / 10, floor: design.floors[r.id] ?? design.floors[r.part ?? ""] ?? defaultFloor(r),
    walls: [...new Set(wallsOf(scene, r.part ?? r.id).map((w) => design.walls[faceKey(w, r.part ?? r.id)] ?? DEFAULT_WALL))].slice(0, 20),
    furniture: zoned(scene, r) ? [] : itemsIn(scene, design, r).map((i) => i.kind).slice(0, 100),
  })),
});

/** `missing` counts the pieces that found no place. */
export function applyProposal(scene: Scene, design: Design, p: Proposal): { design: Design; missing: number } {
  let next = p.style ? { ...design, ...styled(scene, p.style) } : design, missing = 0;
  for (const c of p.rooms) {
    const room = places(scene)[c.room - 1];
    if (!room) continue;
    if (c.wall && !room.part && HEX.test(c.wall)) next = { ...next, walls: { ...next.walls, ...Object.fromEntries(wallsOf(scene, room.id).map((w) => [faceKey(w, room.id), c.wall!])) } };
    // A floor for the whole room runs through all its zones.
    if (c.floor) next = { ...next, floors: { ...Object.fromEntries(Object.entries(next.floors).filter(([id]) => !scene.zones.some((z) => z.id === id && z.part === room.id))), [room.id]: c.floor } };
    if (c.windows) {
      const now = withWindows(scene, mergeWindows(scene.roofs.openings.map((o) => o.spec), next.windows)), done = changeWindows(now, next, room, c.windows);
      next = done.design;
      missing += done.missing;
    }
    if (c.furniture && !zoned(scene, room)) {
      const open = [...c.furniture], old = itemsIn(scene, next, room);
      const kept = old.filter((i) => { const n = open.indexOf(i.kind); if (n >= 0) open.splice(n, 1); return n >= 0; });
      // Pieces in the other zones of the room are in the way, too.
      const whole = scene.rooms.find((r) => r.id === room.part), others = whole ? itemsIn(scene, next, whole).filter((i) => !old.includes(i)) : [];
      const items = furnish(scene, room, open, [...others, ...kept]).filter((i) => !others.includes(i));
      missing += c.furniture.length - items.length;
      next = { ...next, items: [...next.items.filter((i) => !old.includes(i)), ...items] };
    }
  }
  return { design: next, missing };
}

function changeWindows(scene: Scene, design: Design, room: SceneRoom, c: WindowChange): { design: Design; missing: number } {
  let windows = design.windows ?? [];
  const model = Object.hasOwn(MODELS, c.model) ? c.model : "pivot", panes = Math.min(4, Math.max(1, Math.round(c.panes)));
  const put = (o: RoofOpening & { removed?: boolean }) => { windows = [...windows.filter((x) => x.id !== o.id), o]; };
  const ids: string[] = [];
  let missing = 0;
  const now = () => withWindows(scene, mergeWindows(scene.roofs.openings.map((o) => o.spec), windows));
  for (const r of windowsIn(scene, room)) {
    if (c.remove) { put({ ...r.spec, removed: true }); continue; }
    ids.push(r.id);
    if (!c.larger && !c.change_model) continue;
    const grow = c.larger ? 1.25 : 1, o = { ...r.spec, width: r.spec.width * grow, start: r.spec.start - r.spec.depth * (grow - 1) / 2, depth: r.spec.depth * grow, source: "proposal" as const, confidence: 0.5, ...c.change_model ? { model } : {} };
    const fresh = rectIn(scene, o);
    // A change that does not fit is left out and counted.
    if (fresh && !check(now(), fresh).errors.length) put(o); else missing++;
  }
  const add = Math.min(4, Math.max(0, Math.round(c.add)));
  if (add) {
    const size: [number, number] | undefined = panes > 1 ? [78 * panes + 10 * (panes - 1), 118] : undefined;
    const found = suggest(now(), room, design.items, add, { model, cols: panes }, size);
    for (const o of found) { put(o); ids.push(o.id); }
    missing += add - found.length;
  }
  const look: Partial<Look> = { ...Object.hasOwn(FRAMES, c.frame) ? { frame: c.frame } : {}, ...Object.hasOwn(INNER, c.inner) ? { inner: c.inner, innerAt: c.inner === "none" ? 0 : 1 } : {}, ...Object.hasOwn(OUTER, c.outer) ? { outer: c.outer, outerAt: c.outer === "none" ? 0 : 1 } : {}, ...c.open >= 0 && c.open <= 100 ? { open: c.open / 100 } : {} };
  const looks = { ...design.looks };
  for (const id of ids) {
    const l: Look = { ...DEFAULT_LOOK, ...looks[id], ...look };
    looks[id] = c.closed >= 0 && c.closed <= 100 ? { ...l, innerAt: l.inner === "none" ? 0 : c.closed / 100, outerAt: l.outer === "none" ? 0 : c.closed / 100 } : l;
  }
  return { design: { ...design, windows, looks }, missing };
}

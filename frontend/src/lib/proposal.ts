import { DEFAULT_WALL, defaultFloor, HEX, type Design } from "./design.ts";
import { furnish, styled, toWorld } from "./furniture.ts";
import { contains } from "./plan.ts";
import { areaBetween } from "./roof.ts";
import { faceKey, wallsOf, type Scene, type SceneRoom } from "./scene.ts";

/** Answer of the backend. `room` counts from 1, null leaves things as they are. */
export type Proposal = {
  title: string; explanation: string; style: string | null;
  rooms: { room: number; wall: string | null; floor: string | null; furniture: string[] | null }[];
};

const itemsIn = (scene: Scene, design: Design, room: SceneRoom) =>
  design.items.filter((i) => { const { x, z } = toWorld(scene, i); return contains(room.polygon, x, z); });
/** Rooms, each followed by its zones. */
const places = (scene: Scene) => scene.rooms.flatMap((r) => [r, ...scene.zones.filter((z) => z.part === r.id)]);
const zoned = (scene: Scene, r: SceneRoom) => scene.zones.some((z) => z.part === r.id);

/** Everything that is sent to the AI. */
export const request = (scene: Scene, design: Design, wish: string) => ({
  wish, style: design.style ?? null,
  rooms: places(scene).map((r, _, all) => ({
    part_of: r.part ? all.findIndex((o) => o.id === r.part) + 1 : null, low: Math.round(areaBetween(r.cells, 0, 2) * 10) / 10,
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

import { DEFAULT_WALL, defaultFloor, HEX, type Design } from "./design.ts";
import { furnish, styled, toWorld } from "./furniture.ts";
import { faceKey, roomAt, wallsOf, type Scene, type SceneRoom } from "./scene.ts";

/** Answer of the backend. `room` counts from 1, null leaves things as they are. */
export type Proposal = {
  title: string; explanation: string; style: string | null;
  rooms: { room: number; wall: string | null; floor: string | null; furniture: string[] | null }[];
};

const itemsIn = (scene: Scene, design: Design, room: SceneRoom) =>
  design.items.filter((i) => { const { x, z } = toWorld(scene, i); return roomAt(scene.rooms, x, z) === room; });

/** Everything that is sent to the AI. */
export const request = (scene: Scene, design: Design, wish: string) => ({
  wish, style: design.style ?? null,
  rooms: scene.rooms.map((r) => ({
    name: r.name, function: r.fn, area: Math.round(r.area * 10) / 10, floor: design.floors[r.id] ?? defaultFloor(r),
    walls: [...new Set(wallsOf(scene, r.id).map((w) => design.walls[faceKey(w, r.id)] ?? DEFAULT_WALL))].slice(0, 20),
    furniture: itemsIn(scene, design, r).map((i) => i.kind).slice(0, 100),
  })),
});

/** `missing` counts the pieces that found no place. */
export function applyProposal(scene: Scene, design: Design, p: Proposal): { design: Design; missing: number } {
  let next = p.style ? { ...design, ...styled(scene, p.style) } : design, missing = 0;
  for (const c of p.rooms) {
    const room = scene.rooms[c.room - 1];
    if (!room) continue;
    if (c.wall && HEX.test(c.wall)) next = { ...next, walls: { ...next.walls, ...Object.fromEntries(wallsOf(scene, room.id).map((w) => [faceKey(w, room.id), c.wall!])) } };
    if (c.floor) next = { ...next, floors: { ...next.floors, [room.id]: c.floor } };
    if (c.furniture) {
      const open = [...c.furniture], old = itemsIn(scene, next, room);
      const kept = old.filter((i) => { const n = open.indexOf(i.kind); if (n >= 0) open.splice(n, 1); return n >= 0; });
      const items = furnish(scene, room, open, kept);
      missing += c.furniture.length - items.length;
      next = { ...next, items: [...next.items.filter((i) => !old.includes(i)), ...items] };
    }
  }
  return { design: next, missing };
}

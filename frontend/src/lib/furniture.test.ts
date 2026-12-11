import assert from "node:assert/strict";
import { test } from "node:test";
import { areaBoxes, faceWidth, furnish, KINDS, obstacles, roomOf, spotFor, STYLES, styled, toItem, toWorld, viewpoint } from "./furniture.ts";
import { SAMPLE } from "./sample.ts";
import { buildScene, roomAt, walk } from "./scene.ts";

const scene = buildScene(SAMPLE);
const room = (id: string) => scene.rooms.find((r) => r.id === id)!;
const kinds = (id: string) => furnish(scene, room(id)).map((i) => i.kind);
const all = scene.rooms.flatMap((r) => furnish(scene, r));

test("rooms are furnished by their function", () => {
  assert.deepEqual(kinds("living"), ["sofa", "coffee", "tv", "dining", "shelf", "armchair", "floorlamp", "plant", "pendant"]);
  assert.deepEqual(kinds("bedroom"), ["bed2", "night", "night", "wardrobe", "plant", "pendant"]);
  for (const k of ["tub", "toilet", "basin"]) assert.ok(kinds("bath").includes(k), k);
  for (const k of ["kitchen", "fridge"]) assert.ok(kinds("kitchen").includes(k), k);
  assert.deepEqual(furnish(scene, { ...room("bath"), fn: "unknown" }).map((i) => i.kind), ["pendant"]);
  assert.ok(!kinds("balcony").includes("pendant"));
});

test("every piece stands completely in its room and no two overlap", () => {
  for (const r of scene.rooms) for (const i of furnish(scene, r)) assert.equal(roomOf(scene, i.kind, toWorld(scene, i))?.id, r.id, i.kind);
  const boxes = all.filter((i) => !KINDS[i.kind].hangs).map((i) => ({ i, s: toWorld(scene, i) }));
  for (const a of boxes) for (const b of boxes) if (a.i !== b.i)
    assert.equal(obstacles(scene, [a.i], b.s.x, b.s.z).length, 1, `${a.i.kind} covers ${b.i.kind}`);
});

test("the visitor still gets through every furnished door", () => {
  for (const d of scene.doors.filter((d) => !scene.solid.includes(d.leaf))) {
    const { x, z, angle } = d.frame, nx = -Math.sin(angle), nz = Math.cos(angle);
    const from = [x - nx * 0.8, z - nz * 0.8] as const;
    const at = walk([...scene.solid, ...obstacles(scene, all, ...from)], ...from, nx * 1.5, nz * 1.5);
    assert.notEqual(roomAt(scene.rooms, ...at)?.id, roomAt(scene.rooms, ...from)?.id, d.frame.wall);
  }
});

test("the television faces the sofa", () => {
  const items = furnish(scene, room("living"));
  const [sofa, tv] = ["sofa", "tv"].map((k) => items.find((i) => i.kind === k)!);
  assert.ok(Math.cos(sofa.angle - tv.angle) < -0.99);
  const a = toWorld(scene, sofa), b = toWorld(scene, tv);
  for (const t of [0.4, 0.5, 0.6, 0.7]) {
    const others = items.filter((i) => i.kind !== "coffee" && !KINDS[i.kind].hangs);
    assert.equal(obstacles(scene, others, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t).length, others.length);
  }
});

test("a tiny room stays empty instead of overfull", () => {
  const polygon: [number, number][] = [[0, 0], [0.4, 0], [0.4, 0.4], [0, 0.4]];
  assert.deepEqual(furnish(scene, { ...room("bedroom"), polygon, centre: [0.2, 0.2] }), []);
});

test("furniture keeps its place in the plan when the plan grows or is recalibrated", () => {
  const item = toItem(scene, "sofa", { x: 1, z: 1, angle: 0 });
  const twice = buildScene({ ...SAMPLE, m_per_pt: 2 });
  assert.deepEqual(toWorld(twice, item), { x: 2, z: 2, angle: 0 });
});

test("furniture blocks the way, but never traps who stands inside", () => {
  const sofa = toItem(scene, "sofa", { x: -2, z: -2, angle: 0 });
  assert.equal(obstacles(scene, [sofa], -2, -2).length, 0);
  const [, z] = walk([...scene.solid, ...obstacles(scene, [sofa], -2, -0.5)], -2, -0.5, 0, -2);
  assert.ok(Math.abs(z - (-2 + KINDS.sofa.d / 2 + 0.25)) < 0.01);
});

test("one more piece finds a free place", () => {
  const items = furnish(scene, room("living")).filter((i) => !KINDS[i.kind].hangs);
  const s = spotFor(scene, room("living"), "armchair", items);
  assert.equal(obstacles(scene, items, s.x, s.z).length, items.length);
});

test("a style covers all indoor rooms", () => {
  for (const id of Object.keys(STYLES)) {
    const d = styled(scene, id);
    assert.deepEqual(Object.keys(d.floors).sort(), ["bath", "bedroom", "hall", "kitchen", "living"]);
    assert.ok(d.walls["north:living"] && !d.walls["balcony-east:balcony"]);
  }
});

test("a wall area keeps its size, leaves windows free and starts at the viewer's left", () => {
  assert.ok(Math.abs(faceWidth(scene, "north", "living") - 5.775) < 0.01);
  const boxes = (wall: string, r: string, a: object) => areaBoxes(scene, { [`${wall}:${r}`]: [{ left: 0, width: 100, bottom: 0, height: 100, color: "#123456", ...a }] });
  const surface = (b: ReturnType<typeof boxes>) => b.reduce((s, p) => s + p.length * (p.y1 - p.y0), 0);
  assert.ok(Math.abs(surface(boxes("north", "living", {})) - (5.775 * 2.6 - 2.4 * 1.3)) < 0.02);
  // Looking south from the living room the left end is in the east; looking north it is in the west.
  assert.ok(boxes("living-south", "living", { width: 0.4 })[0].x > 0 - 0.4);
  const west = boxes("north", "living", { width: 0.4 });
  assert.ok(west.length === 1 && west[0].x < -5);
  // The painted side faces the room.
  assert.ok(west[0].z > -4 + 0.15 && west[0].z < -4 + 0.16);
});

test("the presentation shows a room from a free corner, looking to its middle", () => {
  for (const r of scene.rooms) {
    const { at: [x, z], yaw } = viewpoint(scene, all, r), d = Math.hypot(r.centre[0] - x, r.centre[1] - z);
    assert.equal(roomAt(scene.rooms, x, z)?.id, r.id);
    assert.equal(obstacles(scene, all, x, z).length, all.filter((i) => !KINDS[i.kind].hangs).length, r.id);
    if (!r.outdoor) assert.ok(d > 0.5, r.id);
    if (d) assert.equal(roomAt(scene.rooms, x - Math.sin(yaw) * d, z - Math.cos(yaw) * d)?.id, r.id);
  }
});

test("a hanging lamp is in nobody's way", () => {
  const lamp = furnish(scene, room("living")).find((i) => i.kind === "pendant")!, { x, z } = toWorld(scene, lamp);
  assert.deepEqual(obstacles(scene, [lamp], x + 1, z), []);
  const under = spotFor(scene, room("living"), "dining", [lamp]);
  assert.ok(Math.hypot(under.x - x, under.z - z) < 0.5);
});

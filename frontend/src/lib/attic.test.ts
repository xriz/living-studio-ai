import assert from "node:assert/strict";
import { test } from "node:test";
import { costs } from "./costs.ts";
import { furnishRoom, furnishZone, KINDS, layouts, obstacles, partsOf, roomOf, spotFor, startIn, toWorld, underCeiling, walkable } from "./furniture.ts";
import { area, contains, type Plan } from "./plan.ts";
import { applyProposal, request } from "./proposal.ts";
import { areaBetween, ceilingCells, cheeks, clip, heightOf, livingSpace, roofAt, type Pt } from "./roof.ts";
import { ATTIC, SAMPLE } from "./sample.ts";
import { buildScene, faceArea, faceKey, roomAt, walk } from "./scene.ts";
import { keepIds, moveCorner, onEdge, proposeZones, pruneZones, splitAt, usesOf } from "./zones.ts";

const close = (a: number, b: number, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);
const scene = buildScene(ATTIC), open = scene.rooms[0], tan = Math.tan(40 * Math.PI / 180);
const all = scene.rooms.flatMap((r) => furnishRoom(scene, r));
/** Always the same numbers, so that a failure can be repeated. */
const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test("a gable roof has the height that knee wall and pitch give", () => {
  const z = (y: number) => y - 3.5; // the middle of the flat is the origin
  close(scene.roofAt(2, z(0.15)), 1);
  close(scene.roofAt(2, z(1.15)), 1 + tan);
  close(scene.roofAt(2, z(5.85)), 1 + tan);
  close(scene.heightAt(2, z(3.5)), 2.7);
  assert.equal(buildScene(SAMPLE).roofAt(0, 0), Infinity);
});

test("the parts of a ceiling cover each room exactly once and have the right height", () => {
  const rnd = random(7);
  for (const r of scene.rooms) {
    close(r.cells.reduce((s, c) => s + area(c.polygon), 0), r.area, 1e-3);
    for (let n = 0; n < 300; n++) {
      const x = (rnd() - 0.5) * 9, y = (rnd() - 0.5) * 7;
      if (!contains(r.polygon, x, y)) continue;
      const c = r.cells.filter((c) => contains(c.polygon, x, y));
      assert.equal(c.length, 1);
      close(heightOf(c[0].f, x, y), scene.heightAt(x, y), 1e-5);
    }
  }
});

test("random roofs over random rooms: parts add up, also with hips, dormers and L-shaped rooms", () => {
  const rnd = random(42);
  for (let n = 0; n < 60; n++) {
    const w = 4 + rnd() * 8, h = 3 + rnd() * 6, cut = rnd() < 0.5, line = (x1: number, y1: number, x2: number, y2: number, side: 1 | -1, k: number) => ({ id: `r${k}`, x1, y1, x2, y2, side, knee: rnd() * 1.5, pitch: 15 + rnd() * 60, confidence: 1 });
    const polygon: Pt[] = cut ? [[0, 0], [w, 0], [w, h / 2], [w / 2, h / 2], [w / 2, h], [0, h]] : [[0, 0], [w, 0], [w, h], [0, h]];
    const roofs = [line(0, 0, w, 0, 1, 0), line(0, h, w, h, -1, 1), line(0, 0, 0, h, -1, 2), line(w, 0, w, h, 1, 3)].slice(0, 1 + Math.floor(rnd() * 4));
    const plan: Plan = { ...SAMPLE, walls: [], openings: [], rooms: [{ ...SAMPLE.rooms[0], polygon }], roofs, roof_openings: [{ id: "d", roof_id: "r0", kind: "dormer", offset: w / 4, width: 1.5, start: -0.3, depth: 2, height: 2.3, confidence: 1 }] };
    const s = buildScene(plan), [r] = s.rooms;
    close(r.cells.reduce((sum, c) => sum + area(c.polygon), 0), r.area, 2e-3);
    close(areaBetween(r.cells, -1, 1) + areaBetween(r.cells, 1, 2) + areaBetween(r.cells, 2, 99), r.area, 2e-3);
    for (const c of r.cells) for (const [x, z] of c.polygon) assert.ok(heightOf(c.f, x, z) <= s.height + 1e-3);
  }
});

test("a room that a wall cuts at an angle keeps its area when it is divided", () => {
  const rnd = random(3), poly: Pt[] = [[0, 0], [6, 0.5], [7, 4], [3, 3], [2.5, 6], [-0.5, 5]];
  for (let n = 0; n < 100; n++) {
    const a = rnd() * 7, h: [number, number, number] = [Math.cos(a), Math.sin(a), -Math.cos(a) * rnd() * 6 - Math.sin(a) * rnd() * 5];
    close(area(clip(poly, h)) + area(clip(poly, [-h[0], -h[1], -h[2]])), area(poly), 1e-9);
  }
});

test("a dormer lifts the ceiling, has sides and leaves the window free", () => {
  close(scene.heightAt(2 - 4.5, 0.4 - 3.5), 2.4); // in the dormer
  close(scene.heightAt(4 - 4.5, 0.4 - 3.5), 1 + 0.25 * tan); // beside it
  const sides = cheeks(open.polygon, open.cells, scene.roofs);
  assert.ok(sides.length >= 2 && sides.every((c) => c.top === 2.4));
  const window = scene.panes.find((p) => p.wall === "north")!;
  for (const k of [-0.5, 0, 0.5]) assert.ok(scene.roofAt(window.x + k * window.length, window.z) >= window.y1);
});

test("walls end below the slope: the gable wall loses the triangles", () => {
  const without = buildScene({ ...ATTIC, roofs: [], roof_openings: [], openings: [] }), gable = (s: typeof scene) => s.pieces.filter((p) => p.wall === "middle").reduce((n, p) => n + faceArea(s, p), 0);
  const low = (2.7 - 1) / tan; // run of the slope up to the flat ceiling
  const bare = buildScene({ ...ATTIC, roof_openings: [], openings: [] });
  // The wall is 7.15 m long and reaches 0.225 m beyond the knee line on both sides.
  const run = low + 0.225;
  close(gable(without) - gable(bare), run * run * tan, 0.03);
});

test("areas below one and two metres follow from the geometry, living space counts them half", () => {
  const s = buildScene({ ...ATTIC, roof_openings: [] }), r = s.rooms.find((x) => x.id === "bath")!, w = 8.85 - 6.075, to2 = 1 / tan;
  close(areaBetween(r.cells, -1, 1), 0, 1e-3);
  close(areaBetween(r.cells, 1, 2), w * to2, 1e-3);
  close(livingSpace(r), r.area - w * to2 / 2, 1e-3);
  close(livingSpace({ ...r, outdoor: true }), r.area / 4);
  const flat = buildScene(SAMPLE).rooms[0];
  close(livingSpace(flat), flat.area, 1e-6);
});

test("no piece of furniture reaches through a slope, and its users can stand", () => {
  assert.ok(all.length > 12, `${all.length}`);
  for (const i of all) {
    const s = toWorld(scene, i), k = KINDS[i.kind];
    assert.ok(underCeiling(scene, i.kind, s), i.kind);
    if (!k.hangs && !k.flat) for (const [, x, y, z, w, h, d] of partsOf(scene, i.kind, s)) for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const c = Math.cos(s.angle), n = Math.sin(s.angle), px = x + a * w / 2, pz = z + b * d / 2;
      assert.ok(scene.heightAt(s.x + px * c - pz * n, s.z + px * n + pz * c) >= y + h - 0.002, i.kind);
    }
  }
});

test("under the slope a wardrobe is refused, a fitted one is cut to size", () => {
  const at = { x: 6.6 + 0.6 - 4.5, z: 6.85 - 0.32 - 3.5, angle: Math.PI };
  assert.equal(roomOf(scene, "wardrobe", at), undefined);
  assert.equal(roomOf(scene, "lowboard", { ...at, x: 3 })?.id, "bath");
  const tops = partsOf(scene, "fitted", { x: 6.075 + 0.32 - 4.5, z: 6.85 - 1.1 - 3.5, angle: -Math.PI / 2 }).filter((p) => p[0] === "white").map((p) => p[5]);
  assert.equal(tops.length, 8);
  assert.ok(new Set(tops).size > 4 && Math.max(...tops) > Math.min(...tops) + 1);
});

test("uses of an open room stay one room: no wall, no obstacle, no new area", () => {
  const without = buildScene({ ...ATTIC, zones: [] });
  assert.deepEqual(scene.pieces, without.pieces);
  assert.deepEqual(scene.solid.length, without.solid.length);
  assert.equal(scene.rooms.length, 3);
  close(scene.zones.reduce((s, z) => s + z.area, 0), open.area, 1e-9);
  const p = walk(scene.solid, -2, 1, 0, -1.5); // from dining to living across the border
  assert.ok(p[1] < -0.4);
});

test("an open room is furnished as one: every use gets its own, nothing overlaps or shuts a door", () => {
  const items = furnishRoom(scene, open), zone = (id: string) => scene.zones.find((z) => z.id === id)!;
  const count = (k: string) => items.filter((i) => i.kind === k).length;
  for (const k of ["sofa", "dining", "kitchen"]) assert.equal(count(k), 1, k);
  for (const [k, id] of [["sofa", "live"], ["dining", "eat"], ["kitchen", "cook"]]) {
    const { x, z } = toWorld(scene, items.find((i) => i.kind === k)!);
    assert.ok(contains(zone(id).polygon, x, z), k);
  }
  const solid = items.filter((i) => !KINDS[i.kind].hangs && !KINDS[i.kind].flat), rects = solid.map((i) => ({ ...toWorld(scene, i), w: KINDS[i.kind].w, d: KINDS[i.kind].d }));
  for (const a of solid) for (const b of solid) if (a !== b) assert.equal(obstacles(scene, [a], toWorld(scene, b).x, toWorld(scene, b).z).length, 1, `${a.kind} covers ${b.kind}`);
  assert.ok(walkable(scene, open, rects));
  // Across the middle of the door no one gets through.
  assert.ok(!walkable(scene, open, [...rects, { x: 1.2, z: 3.2 - 3.5, angle: 0, w: 0.5, d: 6.6 }, { x: 0.9, z: 0, angle: 0, w: 1, d: 6.7 }]));
});

test("furnishing one use leaves the others alone", () => {
  const before = furnishRoom(scene, open), eat = scene.zones.find((z) => z.id === "eat")!, others = before.filter((i) => { const { x, z } = toWorld(scene, i); return !contains(eat.polygon, x, z); });
  const after = furnishZone(scene, eat, others);
  for (const i of others) assert.ok(after.includes(i));
  const { design } = applyProposal(scene, { walls: {}, floors: {}, areas: {}, items: before }, { title: "", explanation: "", style: null, rooms: [{ room: 3, wall: null, floor: "tile", furniture: ["plant"] }] });
  assert.equal(request(scene, design, "x").rooms[2].part_of, 1);
  const kitchen = ATTIC.zones[0];
  assert.deepEqual(design.floors, { [request(scene, design, "x").rooms[2].name === "Essen" ? "eat" : kitchen.id]: "tile" });
  for (const i of others) assert.ok(design.items.includes(i), i.kind);
});

test("arrangements differ, are sorted by their rating and all keep the rules", () => {
  const list = layouts(scene, open);
  assert.ok(list.length > 1 && list.every((l, i) => !i || list[i - 1].score >= l.score));
  for (const l of list) for (const i of l.items) assert.ok(underCeiling(scene, i.kind, toWorld(scene, i)) && roomOf(scene, i.kind, toWorld(scene, i)), i.kind);
});

test("the floor of a zone is paid once", () => {
  const floors = (f: Record<string, string>) => costs(scene, { walls: {}, floors: f, areas: {}, items: [] }).filter((r) => r.key.startsWith("floor:"));
  const sum = (f: Record<string, string>) => floors(f).reduce((s, r) => s + r.amount, 0);
  close(sum({}), sum({ cook: "tile", open: "herringbone" }), 0.03);
  assert.equal(floors({ cook: "tile" }).length, 2);
});

test("nobody walks through a slope, who ducks gets further", () => {
  const go = (head: number) => walk(scene.solid, 4 - 4.5, 0, 0, -10, 0.25, (x, z) => scene.heightAt(x, z) >= head)[1];
  close(scene.heightAt(-0.5, go(1.75)), 1.75, 0.06);
  assert.ok(go(1.2) < go(1.75) - 0.3);
  for (const r of scene.rooms) { const [x, z] = startIn(scene, all, r); assert.ok(scene.heightAt(x, z) >= 1.8 && roomAt(scene.rooms, x, z) === r); }
});

test("columns and low beams are in the way, of people and of furniture", () => {
  const s = buildScene({ ...SAMPLE, fixtures: [{ id: "c", kind: "column", x: 2.8, y: 2.3, width: 0.4, height: 0.4 }, { id: "b", kind: "beam", x: 0.2, y: 4, width: 3, height: 0.2, bottom: 2.3 }] });
  assert.equal(s.posts.length, 2);
  const [x] = walk(s.solid, -4, -1.5, 8, 0);
  assert.ok(x < 3 - 5 - 0.2);
  const spot = spotFor(s, s.rooms[0], "dining", []);
  assert.ok(Math.hypot(spot.x + 2, spot.z + 1.5) > 0.6);
});

test("names show the uses of an open room, others stay as they are", () => {
  assert.deepEqual(usesOf("Wohnen / Essen / Küche"), ["living", "dining", "kitchen"]);
  assert.deepEqual(usesOf("Wohnküche"), ["living", "kitchen"]);
  assert.deepEqual(usesOf("Living / Dining / Kitchen"), ["living", "dining", "kitchen"]);
  assert.equal(usesOf("Open Plan Living").length, 3);
  for (const name of ["Schlafen", "Bad", "Küche", "Raum 3"]) assert.ok(usesOf(name).length < 2, name);
  assert.deepEqual(proposeZones(SAMPLE, SAMPLE.rooms[0]), []);
});

test("proposed zones fill the room exactly, are marked as unsure and follow the labels of the plan", () => {
  const rooms = [ATTIC.rooms[0], { ...ATTIC.rooms[0], polygon: [[0, 0], [8, 0], [8, 3], [3, 3], [3, 7], [0, 7]] as Pt[] }];
  for (const room of rooms) for (const name of ["Wohnen / Essen / Küche", "Wohnküche", "Loft", "Wohnen / Arbeiten"]) {
    const zones = proposeZones(ATTIC, { ...room, name });
    assert.ok(zones.length > 1 && zones.every((z) => z.confidence < 0.7 && z.room_id === room.id));
    close(zones.reduce((s, z) => s + area(z.polygon), 0), area(room.polygon), 1e-6);
  }
  const labels = [{ function: "kitchen", x: 5, y: 1 }, { function: "living", x: 1, y: 1 }, { function: "dining", x: 5, y: 6 }];
  const zones = proposeZones(ATTIC, { ...ATTIC.rooms[0], labels });
  for (const l of labels) assert.ok(contains(zones.find((z) => z.function === l.function)!.polygon, l.x, l.y), l.function);
  close(zones.reduce((s, z) => s + area(z.polygon), 0), area(ATTIC.rooms[0].polygon), 1e-6);
});

test("a kitchen goes to its pipes", () => {
  for (const x of [0.5, 5.2]) {
    const zones = proposeZones({ ...ATTIC, fixtures: [{ id: "k", kind: "kitchen", x, y: 3, width: 0.4, height: 0.4 }] }, { ...ATTIC.rooms[0], polygon: [[0.15, 0.15], [5.925, 0.15], [5.925, 4], [0.15, 4]] });
    assert.ok(contains(zones.find((z) => z.function === "kitchen")!.polygon, x + 0.2, 3.2));
  }
});

test("zones can be split and their borders moved, the rooms never change", () => {
  const plan: Plan = { ...ATTIC, zones: [] }, two = splitAt(plan, [3, 1], [3, 6])!;
  assert.deepEqual(two.rooms, ATTIC.rooms);
  assert.deepEqual(two.walls, ATTIC.walls);
  assert.equal(two.zones.length, 2);
  const i = two.zones[0].polygon.findIndex((p) => Math.abs(p[0] - 3) < 1e-9 && Math.abs(p[1] - 0.15) < 1e-9);
  const moved = moveCorner(two, two.zones[0].id, i, [4, 1]);
  assert.deepEqual(moved.zones.map((z) => z.polygon.some((p) => Math.abs(p[0] - 4) < 1e-6 && Math.abs(p[1] - 0.15) < 1e-6)), [true, true]); // stays on the wall
  close(moved.zones.reduce((s, z) => s + area(z.polygon), 0), area(ATTIC.rooms[0].polygon), 1e-6);
  assert.equal(splitAt(plan, [-5, -5], [-4, -5]), null);
  assert.deepEqual(onEdge([[0, 0], [2, 0], [2, 2], [0, 2]], [1, -3]), [1, 0]);
});

test("a room with a new shape loses its zones, the others keep theirs", () => {
  const rooms = ATTIC.rooms.map((r) => r.id === "open" ? { ...r, polygon: r.polygon.slice(0, 3) } : r);
  assert.equal(pruneZones(ATTIC, { ...ATTIC, rooms }).zones.length, 0);
  assert.equal(pruneZones(ATTIC, { ...ATTIC, rooms: ATTIC.rooms.map((r) => ({ ...r, name: "x" })) }).zones.length, 3);
});

test("a new analysis keeps the design: what stays in place keeps its id", () => {
  const fresh: Plan = { ...SAMPLE, walls: SAMPLE.walls.map((w) => ({ ...w, id: `n-${w.id}`, x1: w.x1 + 0.01 })), rooms: SAMPLE.rooms.map((r) => ({ ...r, id: `n-${r.id}` })), openings: SAMPLE.openings.map((o) => ({ ...o, wall_id: `n-${o.wall_id}` })) };
  const kept = keepIds(SAMPLE, fresh);
  assert.deepEqual(kept.walls.map((w) => w.id), SAMPLE.walls.map((w) => w.id));
  assert.deepEqual(kept.rooms.map((r) => r.id), SAMPLE.rooms.map((r) => r.id));
  assert.ok(kept.openings.every((o) => kept.walls.some((w) => w.id === o.wall_id)));
  assert.equal(keepIds({ ...SAMPLE, page: 1 }, fresh), fresh);
  assert.ok(buildScene(kept).pieces.some((p) => faceKey(p.wall, "living") === "north:living"));
});

test("roofs rise to the side they are told to", () => {
  const cells = ceilingCells([[0, 0], [4, 0], [4, 4], [0, 4]], 3, { planes: [{ id: "a", x: 0, z: 0, t: [1, 0], n: [0, 1], knee: 1, slope: 1, length: 4 }], openings: [] });
  assert.deepEqual(cells.map((c) => c.id).sort(), ["", "a"]);
  assert.equal(roofAt({ planes: [{ id: "a", x: 0, z: 0, t: [1, 0], n: [0, 1], knee: 1, slope: 1, length: 4 }], openings: [] }, 1, 1), 2);
});

test("no window or door sticks out of the roof", () => {
  assert.equal(scene.cramped, 0);
  const bare = buildScene({ ...ATTIC, roof_openings: [] });
  assert.ok(bare.cramped > 0);
  for (const p of [...bare.panes, ...bare.doors.map((d) => d.frame)]) assert.ok(p.y1 <= bare.roofAt(p.x, p.z) + 1e-9, `${p.y1}`);
  assert.ok(bare.panes.length < scene.panes.length);
});

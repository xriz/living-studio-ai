import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE } from "./sample.ts";
import { buildScene, OUTSIDE, roomAt, walk } from "./scene.ts";

const scene = buildScene(SAMPLE);
const centre = (id: string) => scene.rooms.find((r) => r.id === id)!.centre;

test("the plan is centred and keeps its size in metres", () => {
  assert.equal(scene.size, 10);
  assert.equal(scene.height, 2.6);
  const living = scene.rooms.find((r) => r.id === "living")!;
  assert.ok(Math.abs(living.area - 5.775 * 4.775) < 1e-9);
  assert.equal(roomAt(scene.rooms, ...living.centre)?.id, "living");
});

test("the scale of the plan is applied", () => {
  const twice = buildScene({ ...SAMPLE, m_per_pt: 2 });
  assert.equal(twice.size, 20);
  assert.throws(() => buildScene({ ...SAMPLE, m_per_pt: null }));
});

test("wall volume equals the solid wall minus its openings", () => {
  const volume = scene.pieces.filter((p) => p.wall === "middle").reduce((v, p) => v + p.length * (p.y1 - p.y0), 0);
  assert.ok(Math.abs(volume - (8.15 * 2.6 - (0.9 + 0.8) * 2.1)) < 0.05);
  assert.equal(scene.panes.length, 5);
});

test("every wall face knows its room", () => {
  const sides = (wall: string) => new Set(scene.pieces.filter((p) => p.wall === wall).flatMap((p) => p.rooms));
  assert.deepEqual(sides("north"), new Set(["living", "bedroom", OUTSIDE]));
  assert.deepEqual(sides("middle"), new Set(["living", "hall", "bedroom", "bath"]));
  assert.deepEqual(sides("kitchen-east"), new Set(["kitchen", "hall"]));
});

test("walls and windows stop the visitor, at any speed", () => {
  for (const step of [0.05, 1, 30]) for (const [dx, dz] of [[-1, 0], [0, -1], [-1, -1]]) {
    let p = centre("living");
    for (let i = 0; i < 400; i++) p = walk(scene.pieces, ...p, dx * step, dz * step);
    assert.equal(roomAt(scene.rooms, ...p)?.id, "living", `${dx},${dz} step ${step}`);
  }
});

test("doors let the visitor through", () => {
  const bedroom = centre("bedroom");
  const p = walk(scene.pieces, 0, -1.5, 3, 0); // the door is at z = -1.5
  assert.equal(roomAt(scene.rooms, ...p)?.id, "bedroom");
  assert.ok(Math.abs(bedroom[0] - p[0]) < 1.5);
});

test("the visitor slides along a wall", () => {
  const [x0] = centre("living");
  const [x, z] = walk(scene.pieces, x0, -3, 0.5, -5);
  assert.ok(x > x0 + 0.4);
  assert.ok(Math.abs(z - (-4 + 0.15 + 0.25)) < 0.01);
});

test("rooms that are not convex still get a start point inside", () => {
  const polygon: [number, number][] = [[0, 0], [10, 0], [10, 1], [1, 1], [1, 8], [0, 8]];
  const s = buildScene({ ...SAMPLE, rooms: [{ ...SAMPLE.rooms[0], polygon }] });
  assert.ok(roomAt(s.rooms, ...s.rooms[0].centre));
});

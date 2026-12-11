import assert from "node:assert/strict";
import { test } from "node:test";
import { costs, csv, rowSum, sizes, total } from "./costs.ts";
import { parseBook, type Design } from "./design.ts";
import { SAMPLE } from "./sample.ts";
import { buildScene } from "./scene.ts";

const scene = buildScene(SAMPLE);
const empty: Design = { walls: {}, floors: {}, areas: {}, items: [] };
const row = (d: Design, key: string, prices = {}) => costs(scene, d, prices).find((r) => r.key === key);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.05, `${a} is not ${b}`);

test("a room's walls: perimeter times height, less the openings on them", () => {
  const r = scene.rooms.find((r) => r.id === "bedroom")!, s = sizes(scene, empty, "bedroom");
  const length = r.polygon.reduce((l, [x, z], i) => { const [a, b] = r.polygon[(i + 1) % r.polygon.length]; return l + Math.hypot(a - x, b - z); }, 0);
  // Independent of areaBoxes: what the plan says about doors and windows around this room.
  const gap = (kind: string) => scene.openings.filter((o) => o.kind === kind && scene.pieces.some((p) => p.rooms.includes("bedroom") && Math.hypot(p.x - o.x, p.z - o.z) < 0.01)).reduce((w, o) => w + o.width, 0);
  near(s.skirting, length - gap("door") - gap("opening"));
  near(s.wall, length * scene.height - (gap("door") + gap("opening")) * 2.1 - gap("window") * 1.3);
  assert.equal(s.accent, 0);
});

test("floors add up, the balcony only counts with a chosen floor", () => {
  const inside = scene.rooms.filter((r) => !r.outdoor).reduce((s, r) => s + r.area, 0);
  near(row(empty, "floor:oak")!.amount, inside);
  assert.equal(row(empty, "floor:concrete"), undefined);
  const balcony = scene.rooms.find((r) => r.outdoor)!;
  near(row({ ...empty, floors: { [balcony.id]: "tile" } }, "floor:tile")!.amount, balcony.area);
});

test("painted areas, furniture and own prices", () => {
  const items = ["a", "b"].map((id) => ({ id, kind: "plant", x: 0, y: 0, angle: 0 }));
  const d = { ...empty, items, areas: { "north:living": [{ left: 0, width: 0.4, bottom: 0, height: 1, color: "#123456" }] } };
  near(row(d, "accent")!.amount, 0.4);
  assert.equal(rowSum(row(d, "item:plant", { "item:plant": 12.5 })!), 25);
  assert.equal(rowSum(row(d, "item:plant", { "item:plant": 0 })!), 0);
  assert.equal(row(empty, "accent"), undefined);
});

test("the table can be opened in a German spreadsheet", () => {
  const rows = costs(scene, empty, { wall: 1234.5 }), lines = csv(rows).split("\r\n");
  assert.ok(lines[0].startsWith("﻿Position;"));
  assert.match(lines[1], /^Wände streichen;\d+,\d\d;m²;1234,50;\d+,\d\d$/);
  assert.equal(lines.at(-2), `Gesamt;;;;${total(rows).toFixed(2).replace(".", ",")}`);
});

test("only sensible prices are read", () => {
  const v = parseBook(null).variants;
  assert.deepEqual(parseBook({ variants: v, active: v[0].id, prices: { wall: 2, a: -1, b: "3", c: null } }).prices, { wall: 2 });
  assert.deepEqual(parseBook(null).prices, {});
});

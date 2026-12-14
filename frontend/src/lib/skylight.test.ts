import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseBook, sceneOf, type Design } from "./design.ts";
import { furnishRoom, toWorld } from "./furniture.ts";
import type { Plan, RoofOpening } from "./plan.ts";
import { applyProposal, type WindowChange } from "./proposal.ts";
import type { Rect } from "./roof.ts";
import { ATTIC } from "./sample.ts";
import { buildScene, type Scene } from "./scene.ts";
import * as S from "./skylight.ts";

const close = (a: number, b: number, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);
/** The attic without any openings in the roof. */
const bare: Plan = { ...ATTIC, roof_openings: [] }, scene = buildScene(bare), open = scene.rooms.find((r) => r.id === "open")!;
const win = (id: string, offset: number, more: Partial<RoofOpening> = {}): RoofOpening => ({ id, roof_id: "slope-south", kind: "skylight", offset, width: 0.78, start: 0.3, depth: 1.18 * Math.cos(40 * Math.PI / 180), height: 0, confidence: 1, model: "pivot", source: "user", ...more });
const withThese = (base: Scene, ...list: RoofOpening[]) => S.withWindows(base, list);
const get = (s: Scene, id: string): Rect => S.skylights(s).find((r) => r.id === id)!;
const errors = (s: Scene, id: string) => S.check(s, get(s, id)).errors;
const light = (s: Scene, look?: Partial<S.Look>) => S.glassShare(open, S.ports(s, Object.fromEntries(S.skylights(s).map((r) => [r.id, { ...S.DEFAULT_LOOK, ...look }]))).filter((p) => p.depth > 0));
const design: Design = { walls: {}, floors: {}, areas: {}, items: [] };

test("01 one pivot window in a gable roof has its true size and lies in the slope", () => {
  const s = withThese(scene, win("a", 2)), r = get(s, "a"), f = S.frameOf(s, r);
  assert.deepEqual(errors(s, "a"), []);
  close(f.w, 0.78); close(f.h, 1.18); close(f.pitch, 40 * Math.PI / 180);
  // The four corners of the frame lie on the ceiling, the middle of the frame turns around its own axis.
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = S.place(f, x * f.w / 2, y * f.h / 2, 0); close(p[1], s.roofAt(p[0], p[2]), 1e-6); }
  assert.ok(f.Z[1] > 0 && S.place(f, 0, 0, 1)[2] > f.o[2], "looks outwards to the south");
  assert.ok(S.glassArea(r, f) > 0.6 && S.glassArea(r, f) < 0.78 * 1.18);
});

test("02 two windows side by side, 03 three in the open plan room let in more light", () => {
  const [one, two, three] = [[2], [2, 3.2], [1, 2.4, 3.8]].map((at) => withThese(scene, ...at.map((x, i) => win(`w${i}`, x))));
  for (const s of [one, two, three]) for (const r of S.skylights(s)) assert.deepEqual(S.check(s, r).errors, []);
  assert.ok(light(one) < light(two) && light(two) < light(three));
  close(light(three), 3 * light(one), 1e-9);
  // Walls, rooms and heights stay the very same objects.
  assert.ok(three.pieces === scene.pieces && three.rooms === scene.rooms);
});

test("04 the proposal for the kitchen lies in its zone, can be opened and hides no valid place", () => {
  const items = scene.rooms.flatMap((r) => furnishRoom(scene, r));
  for (const z of [...scene.zones, ...scene.rooms]) for (const n of [1, 2]) {
    const found = S.suggest(scene, z, items, n);
    assert.ok(found.length >= 1, z.name);
    let s = scene;
    for (const o of found) s = S.withWindows(s, [...s.roofs.openings.map((r) => r.spec), o]);
    for (const r of S.skylights(s)) assert.deepEqual(S.check(s, r).errors, []);
  }
  const s = withThese(scene, ...S.suggest(scene, scene.zones.find((z) => z.id === "cook")!, items, 1)), [r] = S.skylights(s);
  assert.ok(S.frameOf(s, r).o[0] > 3.4 - 4.5 && S.frameOf(s, r).o[2] > 3.7 - 3.5);
  assert.equal(S.check(s, r).warnings.some((w) => w.includes("Griff")), false);
});

test("05 panorama: three sashes share the width and stay apart", () => {
  const s = withThese(scene, win("p", 3, { cols: 3, rows: 1, gap: 0.1, width: 3 * 0.78 + 0.2 })), r = get(s, "p"), u = S.units(r, S.frameOf(s, r));
  assert.equal(u.length, 3);
  for (const x of u) close(x.w, 0.78);
  close(u[1].x - u[0].x, 0.88);
  assert.deepEqual(errors(s, "p"), []);
});

test("06 a balcony window is only a concept and needs no furniture space", () => {
  assert.match(S.MODELS.balcony.hint!, /Statik/);
  const s = withThese(scene, win("b", 3, { model: "balcony", width: 0.94, start: 0.02 }));
  assert.deepEqual(errors(s, "b"), []);
  assert.deepEqual(S.swung(s, get(s, "b"), 1), []);
});

test("07 the vertical element opens the knee wall below the window", () => {
  const s = buildScene({ ...bare, roof_openings: [win("v", 2.5, { extension: "vertical", start: 0.02, width: 0.94 })] });
  assert.ok(s.panes.length > scene.panes.length);
  const pane = s.panes.find((p) => !scene.panes.some((q) => q.wall === p.wall))!;
  assert.ok(pane.y0 < 0.3 && pane.y1 <= 1, `${pane.y0} to ${pane.y1}`);
  assert.ok(S.check(withThese(scene, win("v", 2.5, { extension: "vertical", start: 0.8 })), get(withThese(scene, win("v", 2.5, { extension: "vertical", start: 0.8 })), "v")).warnings.some((w) => w.includes("Kniestock")));
});

test("08 blackout and 09 a half closed shutter take their share of the light", () => {
  const s = withThese(scene, win("a", 2)), free = light(s);
  close(light(s, { inner: "blackout", innerAt: 1 }) / free, 0.01);
  close(light(s, { outer: "shutter", outerAt: 1 }), 0);
  close(light(s, { outer: "shutter", outerAt: 0.5 }) / free, 0.5);
  assert.ok(light(s, { glass: "sun" }) < free);
});

test("10 a window does not fit into a dormer, 11 slopes may differ in pitch", () => {
  const dormer = buildScene({ ...ATTIC, roof_openings: ATTIC.roof_openings.filter((o) => o.kind === "dormer") }), all = (o: RoofOpening) => S.withWindows(dormer, [...dormer.roofs.openings.map((r) => r.spec), o]);
  assert.ok(errors(all(win("a", 2, { roof_id: "slope-north" })), "a").length);
  assert.deepEqual(errors(all(win("b", 4.6, { roof_id: "slope-north" })), "b"), []);
  const mixed = buildScene({ ...bare, roofs: [bare.roofs[0], { ...bare.roofs[1], pitch: 55 }] }), s = withThese(mixed, win("n", 4, { roof_id: "slope-north" }), win("s", 4, { start: 0.1, depth: 0.6 }));
  close(S.frameOf(s, get(s, "n")).pitch, 40 * Math.PI / 180); close(S.frameOf(s, get(s, "s")).pitch, 55 * Math.PI / 180);
  assert.deepEqual([errors(s, "n"), errors(s, "s")], [[], []]);
});

test("12 outside the roof, across a wall, over another window or in the wrong kind of ceiling is refused", () => {
  const s = (...o: RoofOpening[]) => withThese(scene, ...o);
  assert.ok(errors(s(win("a", -1)), "a").length);
  assert.ok(errors(s(win("a", 2, { start: 2.5 })), "a").length, "reaches into the flat ceiling");
  assert.ok(errors(s(win("a", 6)), "a").length, "across the wall between two rooms");
  assert.match(errors(s(win("a", 2), win("b", 2.4)), "a").join(), /überschneidet/);
  assert.match(errors(s(win("a", 2, { model: "dome" })), "a").join(), /ebene Decke/);
  assert.deepEqual(errors(s(win("f", 3, { roof_id: "", model: "flatfixed", start: 3.1, depth: 0.8 })), "f"), []);
  assert.match(errors(s(win("f", 3, { roof_id: "", start: 3.1, depth: 0.8, model: "pivot" })), "f").join(), /Dachschräge/);
  assert.ok(errors(s(win("f", 3, { roof_id: "", model: "flatfixed", start: 1 })), "f").length, "below a slope");
});

test("13 a post in the way is reported", () => {
  const s = withThese(scene, win("a", 2)), { o } = S.frameOf(s, get(s, "a"));
  const beam = { wall: "x", x: o[0], z: o[2], from: 0, length: 0.2, thickness: 0.2, y0: 0, y1: 2.5, angle: 0, rooms: ["", ""] as [string, string] };
  assert.match(S.check({ ...s, posts: [beam] }, get(s, "a")).errors.join(), /Balken/);
});

test("14 an open sash stops at furniture and opens fully without it", () => {
  const s = withThese(scene, win("a", 2, { start: 0.05, depth: 0.7 })), r = get(s, "a"), [b] = S.swung(s, r, 1);
  assert.equal(S.freeOpening(s, r, [], 1), 1);
  const items = furnishRoom(s, open).filter((i) => i.kind === "wardrobe" || i.kind === "shelf").slice(0, 1);
  const item = items[0] ?? { id: "i", kind: "wardrobe", x: 0, y: 0, angle: 0 };
  // toWorld turns plan units into metres, here one to one.
  const origin = toWorld(s, { ...item, x: 0, y: 0 }), at = { ...item, x: b.x - origin.x, y: b.z - origin.z };
  assert.ok(S.freeOpening(s, r, [at], 1) < 1);
});

test("15 daylight falls with the distance, and sun only comes through the glass", () => {
  const s = withThese(scene, win("a", 3)), r = get(s, "a"), list = S.ports(s).filter((p) => p.depth > 0), f = S.frameOf(s, r);
  const near = S.skyShare(list, open, [f.o[0], 0.85, f.o[2] - 0.5]), far = S.skyShare(list, open, [f.o[0], 0.85, f.o[2] - 4]);
  assert.ok(near > far && far > 0 && near < 1, `${near} ${far}`);
  assert.equal(S.skyShare(list, scene.rooms.find((x) => x.id === "bath")!, [3, 0.85, 2]), 0);
  // Straight through the middle of the glass, from inside to the sun.
  const sun = f.Z, hit: S.V3 = [f.o[0] - f.Z[0], f.o[1] - f.Z[1], f.o[2] - f.Z[2]];
  assert.equal(S.sunThrough(list[0], hit, sun), true);
  assert.equal(S.sunThrough(list[0], [hit[0] + 2, hit[1], hit[2]], sun), false);
  assert.equal(S.sunThrough(list[0], hit, [-sun[0], -sun[1], -sun[2]]), false);
  assert.ok(S.skyGrid(s, open, list).length > 300);
});

test("18 designs keep their windows and looks, broken ones become harmless", () => {
  const look = { ...S.DEFAULT_LOOK, open: 0.4, inner: "blackout", innerAt: 1 }, planned = [win("p", 3, { source: "proposal" })];
  const stored = JSON.parse(JSON.stringify({ variants: [{ id: "a", name: "A", design: { ...design, windows: planned, looks: { p: look }, roof: "slate" } }], active: "a" }));
  const d = parseBook(stored).variants[0].design;
  assert.deepEqual([d.windows, d.looks, d.roof], [planned, { p: look }, "slate"]);
  assert.deepEqual(S.parseLook({ frame: "gold", open: 7, fabric: "red", inner: "toString" }), S.DEFAULT_LOOK);
  const old = parseBook({ walls: {}, floors: {}, items: [] }).variants[0].design;
  assert.ok(!old.windows?.length);
  const bad = parseBook({ variants: [{ id: "a", name: "A", design: { ...design, windows: [null, { id: 1 }, { ...planned[0], width: -1 }], looks: 3 } }], active: "a" }).variants[0].design;
  assert.ok(!bad.windows?.length);
});

test("planned windows replace, add and remove, the plan stays as it was", () => {
  const before = JSON.stringify(ATTIC), base = buildScene(ATTIC), ids = (w: S.PlannedWindow[]) => S.skylights(sceneOf(ATTIC, base, w)).map((r) => r.id);
  assert.deepEqual(ids([]), ["light-kitchen", "light-bath"]);
  assert.deepEqual(ids([win("n", 2), { ...win("light-bath", 7.5), removed: true }]).sort(), ["light-kitchen", "n"]);
  const moved = sceneOf(ATTIC, base, [win("light-kitchen", 3)]);
  close((get(moved, "light-kitchen").along[0] + get(moved, "light-kitchen").along[1]) / 2, 3);
  assert.ok(moved.roofs.openings.some((o) => o.kind === "dormer"));
  assert.equal(JSON.stringify(ATTIC), before);
  assert.equal(moved.pieces, base.pieces);
});

test("the AI adds, changes and removes windows only where that is possible", () => {
  const change: WindowChange = { add: 0, remove: false, larger: false, model: "pivot", change_model: false, panes: 1, frame: "", inner: "", outer: "", open: -1, closed: -1 };
  const go = (d: Design, c: Partial<WindowChange>) => applyProposal(sceneOf(bare, scene, d.windows), d, { title: "", explanation: "", style: null, rooms: [{ room: 1, wall: null, floor: null, furniture: null, windows: { ...change, ...c } }] });
  const one = go(design, { add: 2, frame: "black", inner: "blackout" });
  assert.equal(one.design.windows!.length, 2);
  for (const w of one.design.windows!) assert.deepEqual([w.source, one.design.looks![w.id].frame, one.design.looks![w.id].innerAt], ["proposal", "black", 1]);
  const opened = go(one.design, { open: 50 }).design;
  assert.deepEqual(Object.values(opened.looks!).map((l) => [l.open, l.frame, l.inner]), [[0.5, "black", "blackout"], [0.5, "black", "blackout"]]);
  const gone = go(one.design, { remove: true }).design;
  assert.equal(S.skylights(sceneOf(bare, scene, gone.windows)).length, 0);
  const many = go(design, { add: 999, model: "nonsense", panes: -3, open: 900 }), s = sceneOf(bare, scene, many.design.windows);
  assert.ok(many.design.windows!.length <= 4);
  for (const r of S.skylights(s)) assert.deepEqual(S.check(s, r).errors, []);
});

test("the backend knows the same roof windows", () => {
  const source = readFileSync(new URL("../../../backend/assistant.py", import.meta.url), "utf8");
  const names = (key: string) => source.match(new RegExp(`${key}.*?Literal\\[([^\\]]*)`))![1].match(/\w+/g)!.sort();
  assert.deepEqual(names("Skylight ="), Object.keys(S.MODELS).sort());
  for (const [key, list] of [["frame:", S.FRAMES], ["inner:", S.INNER], ["outer:", S.OUTER]] as const) assert.deepEqual(names(`    ${key}`), Object.keys(list).sort());
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { copyOf, FLOORS, parseBook, type Design } from "./design.ts";
import { furnish, KINDS, roomOf, STYLES, toWorld } from "./furniture.ts";
import { applyProposal, request, type Proposal } from "./proposal.ts";
import { SAMPLE } from "./sample.ts";
import { buildScene } from "./scene.ts";

const scene = buildScene(SAMPLE), living = scene.rooms.findIndex((r) => r.id === "living") + 1;
const empty: Design = { walls: {}, floors: {}, areas: {}, items: [] };
const plain: Proposal = { title: "", explanation: "", style: null, rooms: [] };
const change = { room: living, wall: null, floor: null, furniture: null };

test("the backend knows the same catalogue", () => {
  const source = readFileSync(new URL("../../../backend/assistant.py", import.meta.url), "utf8");
  const names = (type: string) => source.match(new RegExp(`^${type} = Literal\\[([^\\]]*)`, "m"))![1].match(/\w+/g)!.sort();
  assert.deepEqual(names("Kind"), Object.keys(KINDS).sort());
  assert.deepEqual(names("Floor"), Object.keys(FLOORS).sort());
  assert.deepEqual(names("Style"), Object.keys(STYLES).sort());
});

test("only the room list, the design and the wish are sent", () => {
  const sent = request(scene, { ...empty, items: furnish(scene, scene.rooms[living - 1]) }, "wärmer");
  assert.deepEqual(Object.keys(sent).sort(), ["rooms", "style", "wish"]);
  const r = sent.rooms[living - 1];
  assert.deepEqual([r.function, r.floor, r.walls], ["living", "oak", ["#f4f2ec"]]);
  assert.ok(r.furniture.includes("sofa"));
});

test("a room change wins over the style and leaves other rooms alone", () => {
  const { design } = applyProposal(scene, empty, { ...plain, style: "modern", rooms: [{ ...change, wall: "#112233", floor: "carpet" }] });
  assert.equal(design.style, "modern");
  assert.deepEqual([design.floors.living, design.floors.bedroom], ["carpet", "concrete"]);
  assert.deepEqual([design.walls["north:living"], design.walls["north:bedroom"] === "#112233"], ["#112233", false]);
});

test("kept furniture stays where it is, the rest is removed or placed inside the room", () => {
  const items = furnish(scene, scene.rooms[living - 1]), bed = furnish(scene, scene.rooms.find((r) => r.id === "bedroom")!);
  const before = { ...empty, items: [...items, ...bed] };
  const { design, missing } = applyProposal(scene, before, { ...plain, rooms: [{ ...change, furniture: ["sofa", "tv", "plant", "plant"] }] });
  const now = design.items.filter((i) => !bed.includes(i));
  assert.equal(missing, 0);
  assert.deepEqual(now.map((i) => i.kind).sort(), ["plant", "plant", "sofa", "tv"]);
  for (const kind of ["sofa", "tv"]) assert.ok(now.includes(items.find((i) => i.kind === kind)!), kind);
  for (const i of now) assert.equal(roomOf(scene, i.kind, toWorld(scene, i))?.id, "living");
  assert.deepEqual(design.items.filter((i) => bed.includes(i)), bed);
  assert.deepEqual(before.items.length, items.length + bed.length);
});

test("order does not matter for the coffee table, what does not fit is counted", () => {
  const go = (furniture: string[]) => applyProposal(scene, empty, { ...plain, rooms: [{ ...change, furniture }] });
  assert.deepEqual(go(["coffee", "sofa"]).missing, 0);
  const { design, missing } = go(Array(30).fill("wardrobe"));
  assert.ok(missing > 0 && design.items.length + missing === 30);
});

test("nonsense from the AI changes nothing", () => {
  const bad = { ...plain, rooms: [{ ...change, wall: "red" }, { ...change, room: 99, wall: "#112233" }, { ...change, room: 0, floor: "oak" }] };
  assert.deepEqual(applyProposal(scene, empty, bad).design, empty);
});

test("stored variants are read, old designs become the first one, rubbish becomes an empty one", () => {
  const old = parseBook({ walls: { "a:b": "#112233" }, floors: { a: "gold" }, items: [{ id: "x", kind: "dragon", x: 0, y: 0, angle: 0 }] });
  assert.equal(old.variants.length, 1);
  assert.deepEqual([old.variants[0].design.walls, old.variants[0].design.floors, old.variants[0].design.items], [{ "a:b": "#112233" }, {}, []]);
  const two = { variants: [old.variants[0], copyOf(old.variants[0], "Zwei")], active: "" };
  assert.equal(parseBook(two).active, old.variants[0].id);
  assert.deepEqual(parseBook(JSON.parse(JSON.stringify({ ...two, active: two.variants[1].id }))).active, two.variants[1].id);
  for (const bad of [null, 3, "x", { variants: [] }, { variants: [null] }, { variants: "x" }]) assert.equal(parseBook(bad).variants.length, 1);
});

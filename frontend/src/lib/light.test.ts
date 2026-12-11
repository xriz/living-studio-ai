import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LIGHT, sunAt } from "./light.ts";

const at = (month: number, hour: number, north = 0) => sunAt({ ...DEFAULT_LIGHT, month, hour, north });
const height = (v: number[]) => Math.asin(v[1]) * 180 / Math.PI;

test("the sun stands as high as it does in Germany", () => {
  assert.ok(Math.abs(height(at(6, 13.33)) - 62.4) < 0.5); // 90 - 51 + 23.4
  assert.ok(Math.abs(height(at(12, 12.33)) - 15.6) < 0.5);
  assert.ok(Math.abs(height(at(3, 12.33)) - 39) < 1);
  assert.ok(height(at(6, 1)) < 0 && height(at(12, 17)) < 0 && height(at(6, 20)) > 0);
});

test("it rises in the east, stands in the south at noon and sets in the west", () => {
  const [morning, noon, evening] = [8, 13.33, 19].map((h) => at(6, h));
  assert.ok(morning[0] > 0.5 && evening[0] < -0.5);
  assert.ok(Math.abs(noon[0]) < 0.02 && noon[2] > 0.3); // +z is south, the bottom of the plan
  assert.ok(Math.abs(Math.hypot(...noon) - 1) < 1e-9);
});

test("turning north turns the sun along", () => {
  const [x, , z] = at(6, 13.33, 90); // north is to the right, so south is to the left
  assert.ok(x < -0.3 && Math.abs(z) < 0.02);
});

import { expect, test, type Page } from "@playwright/test";

const open3d = async (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("/demo");
  await expect(page.locator("canvas[data-camera]")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  return errors;
};
const camera = async (page: Page) => (await page.locator("canvas").getAttribute("data-camera"))!.split(",").map(Number);
const view = (page: Page) => page.locator("canvas").screenshot();
const hold = async (page: Page, key: string, ms: number) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

test("the sample flat is labelled, can be turned and zoomed", async ({ page }, info) => {
  const errors = await open3d(page);
  await expect(page.getByText("Beispieldaten", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("orbit.png") });
  const before = await camera(page);
  await page.mouse.move(400, 400);
  await page.mouse.down();
  await page.mouse.move(600, 420, { steps: 8 });
  await page.mouse.up();
  const turned = await camera(page);
  expect(turned[0]).not.toBe(before[0]);
  await page.mouse.wheel(0, -600);
  await expect.poll(async () => Math.hypot(...await camera(page))).toBeLessThan(Math.hypot(...turned) - 0.1);
  expect(errors).toEqual([]);
});

test("colours and floors change the picture, can be undone and survive a reload", async ({ page }, info) => {
  const errors = await open3d(page);
  const plain = await view(page);
  await page.getByRole("button", { name: /^Wohnen/ }).click();
  await page.getByRole("button", { name: "Terrakotta" }).click();
  await page.waitForTimeout(500);
  const painted = await view(page);
  expect(painted.equals(plain)).toBe(false);
  await page.getByRole("button", { name: "Schiefer" }).click();
  await page.waitForTimeout(500);
  const floored = await view(page);
  expect(floored.equals(painted)).toBe(false);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByRole("button", { name: "Eiche" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Wiederholen" }).click();
  await page.getByLabel("Eigene Farbe").fill("#123456");
  await expect(page.getByRole("button", { name: "Terrakotta" })).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await page.getByRole("button", { name: /^Wohnen/ }).click();
  await expect(page.getByLabel("Eigene Farbe")).toHaveValue("#123456");
  await expect(page.getByRole("button", { name: "Schiefer" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Bad/ }).click();
  await expect(page.getByRole("button", { name: "Eiche" })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1000);
  await page.screenshot({ path: info.outputPath("design.png") });
  expect(errors).toEqual([]);
});

test("walking: walls stop, doors open the way, a clicked wall is painted alone", async ({ page }, info) => {
  const errors = await open3d(page);
  await page.getByRole("button", { name: "Begehen" }).click();
  await expect(page.getByRole("status")).toHaveText("Wohnen");
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("walk.png") });
  await page.mouse.click(120, 400); // wall left of the window
  await expect(page.getByRole("heading", { name: "Wandfarbe, Wohnen" })).toBeVisible();
  await page.getByRole("button", { name: "Salbei" }).click();
  await page.getByRole("button", { name: "Alle Wände hier auswählen" }).click();
  await expect(page.getByRole("button", { name: "Salbei" })).toHaveAttribute("aria-pressed", "false");
  await hold(page, "KeyW", 4000);
  const at = await camera(page);
  expect(at[1]).toBe(1.65);
  expect(at[2]).toBeCloseTo(-4 + 0.15 + 0.25, 1); // stopped by the north wall
  await expect(page.getByRole("status")).toHaveText("Wohnen");

  // From the hall straight on through the living room door.
  await page.getByRole("button", { name: /^Flur/ }).click();
  await expect(page.getByRole("status")).toHaveText("Flur");
  await hold(page, "KeyW", 3000);
  await expect(page.getByRole("status")).toHaveText("Wohnen");
  expect(errors).toEqual([]);
});

test("the view from above is level and fits, the minimap follows the visitor", async ({ page }, info) => {
  const errors = await open3d(page);
  await page.getByRole("button", { name: "Von oben" }).click();
  await page.waitForTimeout(800);
  const above = await camera(page);
  expect([above[0], above[2]]).toEqual([0, 0]);
  await page.screenshot({ path: info.outputPath("top.png") });
  await page.getByRole("button", { name: /^Flur/ }).click();
  await page.getByRole("button", { name: "Begehen" }).click();
  await expect(page.getByRole("status")).toHaveText("Flur");
  const marker = page.getByTestId("minimap").locator("g");
  const before = await marker.getAttribute("transform");
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("hall.png") });
  await hold(page, "KeyS", 4000); // the front door is in the way
  await expect(page.getByRole("status")).toHaveText("Flur");
  expect(await marker.getAttribute("transform")).not.toBe(before);
  await page.getByRole("button", { name: /^Balkon/ }).click();
  await expect(page.getByRole("status")).toHaveText("Balkon");
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("balcony.png") });
  expect(errors).toEqual([]);
});

test("touch: the joystick walks", async ({ browser }, info) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, baseURL: "http://127.0.0.1:3100" });
  const page = await context.newPage();
  await open3d(page);
  await page.getByRole("button", { name: "Begehen" }).click();
  await expect(page.getByRole("status")).toHaveText("Wohnen");
  await page.waitForTimeout(300);
  const before = await camera(page);
  const box = (await page.locator("div.size-28").boundingBox())!;
  await page.mouse.move(box.x + 56, box.y + 56);
  await page.mouse.down();
  await page.mouse.move(box.x + 56, box.y + 5, { steps: 3 });
  await page.waitForTimeout(800);
  await page.mouse.up();
  expect((await camera(page))[2]).toBeLessThan(before[2] - 0.3);
  await page.screenshot({ path: info.outputPath("touch.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await context.close();
});

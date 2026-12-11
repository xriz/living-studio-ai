import { readFile } from "node:fs/promises";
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
  await expect(page.getByRole("button", { name: "Eiche", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Wiederholen" }).click();
  await page.getByLabel("Eigene Farbe").fill("#123456");
  await expect(page.getByRole("button", { name: "Terrakotta" })).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await page.getByRole("button", { name: /^Wohnen/ }).click();
  await expect(page.getByLabel("Eigene Farbe")).toHaveValue("#123456");
  await expect(page.getByRole("button", { name: "Schiefer" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Bad/ }).click();
  await expect(page.getByRole("button", { name: "Eiche", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1000);
  await page.screenshot({ path: info.outputPath("design.png") });
  expect(errors).toEqual([]);
});

test("walking: walls stop, doors open the way, a clicked wall is painted alone", async ({ page }, info) => {
  const errors = await open3d(page);
  await page.getByRole("button", { name: "Begehen" }).click();
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Wohnen");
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
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Wohnen");

  // From the hall straight on through the living room door.
  await page.getByRole("button", { name: /^Flur/ }).click();
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Flur");
  await hold(page, "KeyW", 3000);
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Wohnen");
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
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Flur");
  const marker = page.getByTestId("minimap").locator("g");
  const before = await marker.getAttribute("transform");
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("hall.png") });
  await hold(page, "KeyS", 4000); // the front door is in the way
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Flur");
  expect(await marker.getAttribute("transform")).not.toBe(before);
  await page.getByRole("button", { name: /^Balkon/ }).click();
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Balkon");
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("balcony.png") });
  expect(errors).toEqual([]);
});

test("furniture, style and wall areas: add, drag, undo, reload", async ({ page }, info) => {
  const errors = await open3d(page);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("design:demo") ?? "{}").variants[0].design);
  await page.getByRole("button", { name: "Landhaus" }).click();
  await page.getByRole("button", { name: "Wohnung automatisch möblieren" }).click();
  expect((await stored()).items.length).toBeGreaterThan(15);
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("furnished.png") });
  await page.getByRole("button", { name: "Alle Möbel entfernen" }).click();
  expect((await stored()).items).toEqual([]);

  // One piece: it is selected at once and can be dragged, but not out of the room.
  await page.getByRole("button", { name: "Von oben" }).click();
  await page.getByRole("button", { name: /^Wohnen/ }).click();
  await page.getByLabel("Möbel hinzufügen").selectOption("Couchtisch");
  await expect(page.getByRole("heading", { name: "Couchtisch, Wohnen" })).toBeVisible();
  await page.waitForTimeout(500);
  const before = (await stored()).items[0], view0 = await camera(page);
  const drag = async (dx: number) => {
    await page.mouse.move(334, 361);
    await page.mouse.down();
    await page.mouse.move(334 + dx, 361, { steps: 6 });
    await page.mouse.up();
  };
  await drag(60);
  const after = (await stored()).items[0];
  expect(after.x - before.x).toBeGreaterThan(0.5);
  expect(await camera(page)).toEqual(view0);
  await page.getByRole("button", { name: "Um 45° drehen" }).click();
  expect((await stored()).items[0].angle).toBeGreaterThan(after.angle);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Rückgängig" }).click();
  expect((await stored()).items[0]).toEqual(before);
  await page.getByRole("button", { name: "Entfernen", exact: true }).click();
  expect((await stored()).items).toEqual([]);

  // A painted area on one wall.
  await page.getByRole("button", { name: /^Wohnen/ }).click();
  await page.getByRole("button", { name: "Raum automatisch möblieren" }).click();
  await page.getByRole("button", { name: "Begehen" }).click();
  await page.waitForTimeout(500);
  await page.mouse.click(120, 300);
  await page.getByRole("button", { name: "Fläche hinzufügen" }).click();
  await page.getByLabel("Höhe in m").fill("0.8");
  await page.getByLabel("Höhe in m").press("Enter");
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("living.png") });
  await page.reload();
  await expect(page.locator("canvas[data-camera]")).toBeVisible({ timeout: 30_000 });
  const d = await stored();
  expect(d.style).toBe("classic");
  expect(Object.values(d.areas).flat()).toMatchObject([{ height: 0.8, width: 5.78 }]);
  expect(d.items.length).toBeGreaterThan(4);
  await expect(page.getByRole("button", { name: "Landhaus" })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("light: the sun moves, lamps shine at night, quality changes, all survive a reload", async ({ page }, info) => {
  const errors = await open3d(page);
  await page.getByRole("button", { name: "Wohnung automatisch möblieren" }).click();
  const shot = async (name: string) => {
    await page.waitForTimeout(1000);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    return view(page);
  };
  const time = (h: number) => page.getByLabel(/^Uhrzeit/).fill(String(h));
  const shots = [await shot("morning")];
  await time(19.5);
  shots.push(await shot("evening"));
  await page.getByLabel("Norden in Grad").fill("90");
  await page.getByLabel("Norden in Grad").press("Enter");
  shots.push(await shot("north"));
  await time(23);
  await expect(page.getByText("Sonne unter dem Horizont")).toBeVisible();
  shots.push(await shot("night"));
  await page.getByLabel("Leuchten an").check();
  shots.push(await shot("lamps"));
  await page.getByLabel("Qualität").selectOption("Hoch");
  shots.push(await shot("high"));
  await page.getByRole("button", { name: "Begehen" }).click();
  await shot("inside");
  await page.getByRole("button", { name: "Orbit" }).click();
  await page.getByLabel("Qualität").selectOption("Niedrig");
  await time(10);
  await page.getByLabel("Leuchten an").uncheck();
  shots.push(await shot("low"));
  shots.forEach((a, i) => shots.slice(i + 1).forEach((b) => expect(a.equals(b)).toBe(false)));
  await page.reload();
  await expect(page.getByLabel("Qualität")).toHaveValue("low");
  await expect(page.getByLabel("Norden in Grad")).toHaveValue("90");
  await expect(page.getByText("Uhrzeit: 10:00 Uhr")).toBeVisible();
  expect(errors).toEqual([]);
});

test("variants: rename, copy, change, compare side by side, undo, delete, reload", async ({ page }, info) => {
  const errors = await open3d(page);
  const list = page.getByRole("listitem").filter({ hasText: /^(Hell|Dunkel)/ });
  await page.getByLabel("Name der Variante").fill("Hell");
  await page.getByLabel("Name der Variante").press("Enter");
  await page.getByRole("button", { name: "Duplizieren" }).click();
  await page.getByLabel("Name der Variante").fill("Dunkel");
  await page.getByLabel("Name der Variante").press("Enter");
  await page.getByRole("button", { name: "Modern" }).click();
  await expect(list).toHaveText(["Hell", "Dunkel"]);

  await page.getByLabel("Vergleichen mit").selectOption({ label: "Vergleichen mit: Hell" });
  const right = page.getByRole("img", { name: "Vergleich: Hell" });
  await expect(right).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath("compare.png") });
  // Turning the left view turns the right one.
  const before = await right.screenshot();
  await page.mouse.move(200, 500);
  await page.mouse.down();
  await page.mouse.move(320, 480, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect((await right.screenshot()).equals(before)).toBe(false);
  await page.getByRole("button", { name: "Begehen" }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: info.outputPath("compare-walk.png") });
  await page.getByRole("button", { name: "Seiten tauschen" }).click();
  await expect(page.getByRole("img", { name: "Vergleich: Dunkel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Modern" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Vergleich beenden" }).click();
  await expect(page.locator("canvas")).toHaveCount(1);

  await page.getByRole("button", { name: "Löschen" }).click();
  await expect(list).toHaveText(["Dunkel"]);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(list).toHaveText(["Hell", "Dunkel"]);
  await page.reload();
  await expect(list).toHaveText(["Hell", "Dunkel"]);
  expect(errors).toEqual([]);
});

test("the assistant's proposal becomes a new variant beside the old one, errors are shown", async ({ page }, info) => {
  const errors = await open3d(page);
  // Never the paid API.
  let sent: { wish: string; rooms: { name: string }[] } | undefined;
  await page.route("**/api/proposal", (r) => {
    sent = r.request().postDataJSON();
    const living = sent!.rooms.findIndex((x) => x.name === "Wohnen") + 1;
    return r.fulfill({ json: { title: "Warm und grün", explanation: "Terrakotta und Pflanzen.", style: null,
      rooms: [{ room: living, wall: "#b9825f", floor: "carpet", furniture: ["sofa", "coffee", "plant", "plant", "pendant"] }] } });
  });
  await page.getByLabel("Dein Wunsch").fill("wärmer und grüner");
  await page.getByRole("button", { name: "Vorschlag holen" }).click();
  await expect(page.getByRole("button", { name: "Warm und grün" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Terrakotta und Pflanzen.");
  await expect(page.getByRole("img", { name: "Vergleich: Variante 1" })).toBeVisible();
  expect(sent!.wish).toBe("wärmer und grüner");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath("proposal.png") });
  const variants = await page.evaluate(() => JSON.parse(localStorage.getItem("design:demo")!).variants);
  expect(variants.map((v: { design: { items: unknown[] } }) => v.design.items.length)).toEqual([0, 5]);

  await page.route("**/api/proposal", (r) => r.fulfill({ status: 503, json: { detail: "Der KI-Zugang ist noch nicht eingerichtet." } }));
  await page.getByLabel("Dein Wunsch").fill("heller");
  await page.getByRole("button", { name: "Vorschlag holen" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "KI-Zugang" })).toBeVisible();
  await expect(page.getByLabel("Dein Wunsch")).toHaveValue("heller");
  expect(errors.filter((e) => !e.includes("503"))).toEqual([]);
});

test("touch: the joystick walks", async ({ browser }, info) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, baseURL: "http://127.0.0.1:3100" });
  const page = await context.newPage();
  await open3d(page);
  await page.getByRole("button", { name: "Begehen" }).click();
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Wohnen");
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

test("quantities, costs and exports", async ({ page }, info) => {
  const errors = await open3d(page);
  await page.getByRole("button", { name: "Wohnung automatisch möblieren" }).click();
  await page.waitForTimeout(800);
  const file = async (button: string) => {
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
    return { name: d.suggestedFilename(), data: await readFile(await d.path()) };
  };
  const png = await file("Bild (PNG)");
  expect(png.name).toBe("Beispielwohnung-Variante-1.png");
  expect(png.data.length).toBeGreaterThan(20_000); // an empty picture is far smaller
  const glb = await file("3D-Modell (GLB)");
  expect(glb.data.subarray(0, 4).toString()).toBe("glTF");
  expect(glb.data.readUInt32LE(8)).toBe(glb.data.length);
  const model = JSON.parse(glb.data.subarray(20, 20 + glb.data.readUInt32LE(12)).toString());
  expect(model.nodes.some((n: { name?: string }) => n.name === "ground")).toBe(false);
  expect(model.meshes.length).toBeGreaterThan(100);

  await page.getByRole("button", { name: "Mengen und Kosten" }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("report.png"), fullPage: true });
  const before = await page.getByTestId("total").textContent();
  await page.getByLabel("Preis für Küchenzeile je Stück").fill("1234.5");
  await page.getByLabel("Preis für Küchenzeile je Stück").press("Enter");
  await expect(page.getByTestId("total")).not.toHaveText(before!);
  const table = (await file("Tabelle (CSV)")).data.toString();
  expect(table).toContain("Küchenzeile;1,00;Stück;1234,50;1234,50");
  await page.pdf({ path: info.outputPath("report.pdf"), format: "A4" });
  await page.getByRole("button", { name: "Zurück zur 3D-Ansicht" }).click();
  await expect(page.locator("canvas[data-camera]")).toBeVisible();
  await page.getByRole("button", { name: "Duplizieren" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Mengen und Kosten" }).click();
  await expect(page.getByLabel("Preis für Küchenzeile je Stück")).toHaveValue("1234.5");
  await expect(page.getByText("Varianten im Vergleich")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the presentation goes from room to room", async ({ page }, info) => {
  const errors = await open3d(page);
  await page.getByRole("button", { name: "Wohnung automatisch möblieren" }).click();
  await page.getByRole("button", { name: "Präsentieren" }).click();
  await expect(page.locator("aside")).toHaveCount(0);
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("show.png") });
  await page.keyboard.press("PageDown");
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Wohnen");
  await page.getByRole("button", { name: "Nächster Raum" }).click();
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Küche");
  await expect(page.locator("footer")).toContainText("Küche, 8,3 m²");
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("show-room.png") });
  await page.keyboard.press("PageUp");
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Wohnen");
  await page.getByRole("button", { name: "Präsentation beenden" }).click();
  await expect(page.locator("aside")).toBeVisible();
  await expect(page.getByRole("button", { name: "Orbit" })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

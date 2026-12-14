import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return errors;
};
const canvas = (page: Page) => page.locator("canvas[data-camera]");
/** Waits until the picture differs from the one before. */
const changes = async (page: Page, act: () => Promise<unknown>) => {
  const before = await canvas(page).screenshot();
  await act();
  await expect.poll(async () => (await canvas(page).screenshot()).equals(before), { timeout: 10_000 }).toBe(false);
};
const list = (page: Page) => page.getByRole("button", { name: /^Dachfenster \d+$/ });

test("skylights: proposing, placing by click, shades, opening, daylight, undo, reload", async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  await page.goto("/demo/dach");
  await expect(canvas(page)).toBeVisible({ timeout: 30_000 });
  await expect(list(page)).toHaveCount(2);
  await page.getByLabel("Vorschlag für").selectOption({ label: "Ein Fenster für: Essen" });
  await page.getByRole("button", { name: "Vorschlag machen" }).click();
  await expect(list(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(list(page)).toHaveCount(2);

  // Placing: a spot on the roof takes the window, the garden does not.
  await page.getByRole("button", { name: "Dachfenster hinzufügen" }).click();
  await page.waitForTimeout(800);
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height - 60);
  await page.mouse.click(box.x + 20, box.y + box.height - 60);
  await expect(list(page)).toHaveCount(2);
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath("ghost.png") });
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.5);
  await expect(page.getByText("Planungsvorschlag.")).toBeVisible();

  await changes(page, () => page.getByRole("button", { name: "Öffnen", exact: true }).click());
  await page.waitForTimeout(1200);
  await changes(page, () => page.getByLabel("Sonnenschutz außen").selectOption("shutter"));
  await expect(page.getByText("Außen geschlossen: 100 %")).toBeVisible();
  // Far beyond the edge of the roof: marked as wrong, not moved silently.
  await page.getByLabel("Breite gesamt in m").fill("11");
  await page.getByLabel("Breite gesamt in m").press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "nicht vollständig" })).toBeVisible();
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "nicht vollständig" })).toHaveCount(0);
  await page.getByRole("button", { name: "Fertig" }).click();
  await expect(list(page)).toHaveCount(3);

  await page.getByLabel("Anzeige").selectOption("sky");
  const row = page.getByRole("row", { name: /^Wohnen \/ Essen/ }), share = async () => parseInt(await row.getByRole("cell").first().innerText());
  const dark = await share();
  await page.getByRole("button", { name: "Sonnenschutz auf" }).click();
  expect(await share()).toBeGreaterThan(dark);
  await page.screenshot({ path: info.outputPath("daylight.png") });
  for (const v of ["sun", "hours"]) await page.getByLabel("Anzeige").selectOption(v);
  await page.getByLabel("Anzeige").selectOption("");

  await page.waitForTimeout(1000);
  await page.reload();
  await expect(list(page)).toHaveCount(3, { timeout: 30_000 });
  await page.getByRole("button", { name: "Begehen" }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("inside.png") });
  await page.getByRole("button", { name: "Alle schließen" }).click();
  await page.getByRole("button", { name: "Schlafräume verdunkeln" }).click();
  expect(errors).toEqual([]);
});

test("skylights named in the PDF are offered and become part of the plan only on request", async ({ page }, info) => {
  const errors = watch(page), pdf = info.outputPath(`Fenster ${Date.now()}.pdf`);
  execFileSync("uv", ["run", "python", "-c", "import sys, sample; open(sys.argv[1], 'wb').write(sample.sample_pdf(labels=sample.LABELS + [('DFF 78/118', .9, 1.6)], dashed=[(.7, 1, 2.2, 1.18)]))", pdf], { cwd: "../backend" });
  await page.goto("/");
  await page.setInputFiles("input[type=file]", pdf);
  await page.getByRole("button", { name: "Grundriss analysieren" }).click();
  await expect(page.locator("svg g[data-hint]")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator("svg polygon[data-skylight]")).toHaveCount(0);
  const use = page.getByRole("button", { name: "Gefundene Dachfenster einsetzen" });
  await use.click();
  await expect(page.getByText("Zeichne zuerst die Dachschräge ein")).toBeVisible();
  const at = (fx: number) => page.locator("svg g[data-room=Wohnen] polygon").evaluate((el, fx) => { const b = el.getBoundingClientRect(); return [b.x + b.width * fx, b.y] as [number, number]; }, fx);
  await page.getByRole("button", { name: "Dachschräge" }).click();
  await page.mouse.click(...await at(0));
  await page.mouse.click(...await at(1));
  await page.getByLabel("Dachneigung in Grad").fill("40");
  await page.getByLabel("Höhe des Kniestocks in m").fill("1");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await use.click();
  await expect(page.locator("svg g[data-hint]")).toHaveCount(0);
  await expect(page.locator("svg polygon[data-skylight]")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("editor.png") });
  await page.getByRole("button", { name: "Grundriss bestätigen" }).click();
  await page.getByRole("link", { name: "In 3D öffnen" }).click();
  await expect(list(page)).toHaveCount(1, { timeout: 30_000 });
  await list(page).click();
  await expect(page.getByText("aus dem PDF")).toBeVisible();
  expect(errors).toEqual([]);
});

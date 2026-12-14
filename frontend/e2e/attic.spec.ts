import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return errors;
};
const canvas = (page: Page) => page.locator("canvas[data-camera]");
const z = async (page: Page) => Number((await canvas(page).getAttribute("data-camera"))!.split(",")[2]);
const y = async (page: Page) => Number((await canvas(page).getAttribute("data-camera"))!.split(",")[1]);

test("attic: slopes, heights, one room with three uses, walking below the slope", async ({ page }, info) => {
  const errors = watch(page);
  await page.goto("/demo/dach");
  await expect(canvas(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("floor-area")).toHaveText("56,87 m²");
  await expect(page.getByTestId("living-space")).toHaveText("47,99 m²");
  await page.getByRole("button", { name: "Wohnung automatisch möblieren" }).click();
  await page.waitForTimeout(800);
  const plain = await canvas(page).screenshot();
  await page.getByLabel("Raumhöhen zeigen").check();
  await page.waitForTimeout(500);
  expect((await canvas(page).screenshot()).equals(plain)).toBe(false);
  await page.getByLabel("Raumhöhen zeigen").uncheck();
  await page.getByLabel("Decken und Dach zeigen").check();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath("roof.png") });

  // One zone gets its own floor, then the room one for all.
  await page.getByRole("button", { name: "Zone Küche" }).click();
  await page.getByRole("button", { name: "Fliese hell" }).click();
  await expect(page.getByRole("button", { name: "Fliese hell" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Zone Essen" }).click();
  await expect(page.getByRole("button", { name: "Eiche", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Wohnen \/ Essen/ }).click();
  await page.getByRole("button", { name: "Eiche Fischgrät" }).click();
  await page.getByRole("button", { name: "Durchgehend in allen Zonen" }).click();
  await page.getByRole("button", { name: "Zone Küche" }).click();
  await expect(page.getByRole("button", { name: "Eiche Fischgrät" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: /^Wohnen \/ Essen/ }).click();
  await page.getByRole("button", { name: "Andere Anordnung" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Anordnung 2 von \d/ })).toBeVisible();

  // Into the bedroom without furniture in the way: the slope stops whoever stands, ducking helps.
  await page.getByRole("button", { name: "Zone Küche" }).click();
  await page.mouse.click(30, 700);
  await page.getByRole("button", { name: "Alle Möbel entfernen" }).click();
  await page.getByRole("button", { name: /^Schlafen/ }).click();
  await page.getByRole("button", { name: "Begehen" }).click();
  await page.waitForTimeout(800);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2500);
  const stopped = await z(page);
  expect(await y(page)).toBe(1.65);
  // Headroom of 1.75 m is reached 0.89 m behind the knee wall.
  expect(stopped).toBeCloseTo(-3.35 + 0.75 / Math.tan(40 * Math.PI / 180), 0);
  await page.keyboard.press("KeyC");
  await page.waitForTimeout(1500);
  await page.keyboard.up("KeyW");
  expect(await y(page)).toBe(1.1);
  expect(await z(page)).toBeLessThan(stopped - 0.3);
  await page.screenshot({ path: info.outputPath("ducked.png") });
  await page.keyboard.press("KeyC");
  await page.waitForTimeout(300);
  expect(await y(page)).toBe(1.1); // no room to stand up
  expect(errors).toEqual([]);
});

test("a slope and zones are drawn in the floor plan and show up in 3D", async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  const name = `Dach ${Date.now()}`, pdf = info.outputPath(`${name}.pdf`);
  execFileSync("uv", ["run", "python", "sample.py", pdf], { cwd: "../backend" });
  await page.goto("/");
  await page.setInputFiles("input[type=file]", pdf);
  await page.getByRole("button", { name: "Grundriss analysieren" }).click();
  await expect(page.getByRole("button", { name: /^Wohnen/ })).toBeVisible({ timeout: 30_000 });
  const at = (room: string, fx: number, fy: number) => page.locator(`svg g[data-room=${room}] polygon`).evaluate((el, [fx, fy]) => {
    const b = el.getBoundingClientRect();
    return [b.x + b.width * fx, b.y + b.height * fy] as [number, number];
  }, [fx, fy] as const);

  // Two zones in the living room; the number of rooms and walls stays.
  const walls = await page.locator("svg > line").count();
  await page.getByRole("button", { name: "Zone teilen" }).click();
  await page.mouse.click(...await at("Wohnen", 0.5, 0.1));
  await page.mouse.click(...await at("Wohnen", 0.5, 0.9));
  await expect(page.locator("svg g[data-zone]")).toHaveCount(2);
  expect(await page.locator("svg > line").count()).toBe(walls);
  await page.getByRole("button", { name: "Zone Wohnen 2" }).click();
  await page.getByLabel("Name der Zone").fill("Essplatz");
  await page.getByLabel("Name der Zone").press("Enter");
  await page.getByLabel("Nutzung").selectOption("dining");
  await expect(page.locator("svg g[data-zone=Essplatz]")).toBeVisible();

  await page.getByRole("button", { name: "Dachschräge" }).click();
  await page.mouse.click(...await at("Wohnen", 0, 0));
  await page.mouse.click(...await at("Wohnen", 1, 0));
  await page.getByLabel("Dachneigung in Grad").fill("400");
  await page.getByLabel("Höhe des Kniestocks in m").fill("0,9");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByText("Neigung von 1 bis 85")).toBeVisible();
  await page.getByLabel("Dachneigung in Grad").fill("42");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.locator("svg g[data-roof]")).toHaveText("42°, 0,90 m");
  await page.getByRole("button", { name: "Dachfenster" }).click();
  await page.mouse.click(...await at("Wohnen", 0.7, 0.2));
  await expect(page.getByLabel("Breite in m")).toHaveValue("0.8");
  await page.screenshot({ path: info.outputPath("editor.png") });
  await page.getByRole("button", { name: "Grundriss bestätigen" }).click();
  await page.waitForTimeout(1500);
  await page.reload();
  // Zones may still be changed when the building is confirmed.
  await page.getByRole("button", { name: "Zone Essplatz" }).click();
  await expect(page.getByLabel("Nutzung")).toHaveValue("dining");
  await expect(page.getByRole("button", { name: "Mit Nachbarzone verbinden" })).toBeVisible();
  await page.getByRole("link", { name: "In 3D öffnen" }).click();
  await expect(canvas(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Dachgeschoss" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Zone Essplatz" })).toBeVisible();
  await page.getByLabel("Decken und Dach zeigen").check();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("3d.png") });

  // Planned skylights stay proposals until they are put into the plan.
  const id = page.url().split("/").at(-2), openings = async () => ((await (await page.request.get(`/api/projects/${id}`)).json()).plan.roof_openings as { model: string; width: number }[]);
  await page.getByRole("button", { name: "Dachfenster 1", exact: true }).click();
  await page.getByLabel("Fenstertyp").selectOption("top");
  await page.getByLabel("Größe in cm").selectOption("78x98");
  await expect(page.getByText("Änderung vorgeschlagen")).toBeVisible();
  await page.getByRole("combobox", { name: "Rahmen" }).selectOption("oak");
  await page.getByRole("button", { name: "Öffnen", exact: true }).click();
  await expect(page.getByText("Geöffnet: 100 %")).toBeVisible();
  await page.getByRole("button", { name: "Fertig" }).click();
  expect((await openings())[0].model).not.toBe("top");
  await page.getByRole("button", { name: "Vorschläge in den Grundriss übernehmen" }).click();
  await page.getByRole("button", { name: "Ja, in den Grundriss übernehmen" }).click();
  await expect(page.getByRole("button", { name: "Vorschläge in den Grundriss übernehmen" })).toHaveCount(0);
  expect((await openings()).map((o) => o.model)).toEqual(["top"]);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(canvas(page)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Dachfenster 1", exact: true }).click();
  await expect(page.getByText("Bestand.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Rahmen" })).toHaveValue("oak");
  await expect(page.getByText("Geöffnet: 100 %")).toBeVisible();
  await page.getByRole("button", { name: "Fertig" }).click();
  await page.getByRole("button", { name: "Mengen und Kosten" }).click();
  await expect(page.getByRole("columnheader", { name: "Wohnfläche*" })).toBeVisible();
  expect(errors).toEqual([]);
});

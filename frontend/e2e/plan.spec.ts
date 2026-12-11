import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

test("from PDF to confirmed floor plan", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const name = `E2E ${Date.now()}`, pdf = info.outputPath(`${name}.pdf`);
  execFileSync("uv", ["run", "python", "sample.py", pdf], { cwd: "../backend" });

  await page.goto("/");
  await page.screenshot({ path: info.outputPath("home.png"), caret: "initial" });
  await page.setInputFiles("input[type=file]", pdf);
  await page.getByRole("button", { name: "Grundriss analysieren" }).click();
  await expect(page.getByRole("button", { name: /^Wohnen.*27,\d\d m²/ })).toBeVisible({ timeout: 30_000 });

  // The analysis is stored without any further edit.
  await page.reload();
  await expect(page.getByRole("button", { name: /^Küche/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath("editor.png") });

  // Drag a wall end, undo, and leave at once: nothing may be lost.
  const lines = page.locator("svg > line");
  // Playwright treats flat SVG lines as invisible, so click through plan coordinates.
  const at = (i: number, t: number) => lines.nth(i).evaluate((el, t) => {
    const l = el as SVGLineElement, v = (n: string) => Number(l.getAttribute(n));
    const p = new DOMPoint(v("x1") + (v("x2") - v("x1")) * t, v("y1") + (v("y2") - v("y1")) * t).matrixTransform(l.ownerSVGElement!.getScreenCTM()!);
    return [p.x, p.y] as [number, number];
  }, t);
  const before = await lines.nth(3).getAttribute("x1");
  await page.mouse.click(...await at(3, 0.6));
  await expect(page.getByLabel("Wandstärke in m")).toHaveValue("0.15");
  const handle = (await page.locator("svg > circle").first().boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 80, handle.y + 5, { steps: 5 });
  await page.mouse.up();
  expect(await lines.nth(3).getAttribute("x1")).not.toBe(before);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  expect(await lines.nth(3).getAttribute("x1")).toBe(before);
  await page.getByRole("button", { name: "Wiederholen" }).click();
  const moved = await lines.nth(3).getAttribute("x1");
  await page.getByRole("link", { name: "Alle Projekte" }).click();
  await page.getByRole("link", { name }).click();
  await expect(lines.nth(3)).toHaveAttribute("x1", moved!);

  // Calibrate: call the 10 m outer wall 20 m long, areas must grow fourfold.
  await page.getByRole("button", { name: "Maßstab" }).click();
  await page.mouse.click(...await at(0, 0));
  await page.mouse.click(...await at(0, 1));
  await page.getByLabel("Länge in Metern").fill("20");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByText("Maßstab: 1:200")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Wohnen.*110,\d\d m²/ })).toBeVisible();

  await page.getByRole("button", { name: "Grundriss bestätigen" }).click();
  await expect(page.locator("[role=status]:not([data-indicator-status])")).toHaveText("Gespeichert");
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.getByText("Der Grundriss ist bestätigt und geschützt.")).toBeVisible();
  await page.mouse.click(...await at(3, 0.6));
  await page.keyboard.press("Delete");
  await expect(lines).toHaveCount(7);
  await page.screenshot({ path: info.outputPath("confirmed.png") });
  // A confirmed plan opens in 3D with the rooms from the PDF.
  await page.getByRole("link", { name: "In 3D öffnen" }).click();
  await expect(page.locator("canvas[data-camera]")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Wohnen.*110,\d\d m²/ })).toBeVisible();
  await expect(page.getByText("Beispieldaten")).toHaveCount(0);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: info.outputPath("plan3d.png") });
  // The variants live in the project, not in this browser. Quick changes are saved one after the other.
  await page.getByRole("button", { name: "Modern" }).click();
  await page.getByRole("button", { name: "Duplizieren" }).click();
  await page.getByRole("button", { name: "Landhaus" }).click();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("design:")))).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Variante 1 (Kopie)" })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Landhaus" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Variante 1", exact: true }).click();
  await expect(page.getByRole("button", { name: "Modern" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Zurück" }).click();
  await expect(lines).toHaveCount(7);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("mobile.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});

test("a file that is not a PDF is refused", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles("input[type=file]", { name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("no") });
  await expect(page.getByText("Bitte eine PDF-Datei hochladen")).toBeVisible();
});

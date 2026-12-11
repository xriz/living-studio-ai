import { expect, test } from "@playwright/test";

// The test backend runs without a password, so the answers of a protected one are played back here.
test("without a session you get to the login and after it to the projects", async ({ page }) => {
  let inside = false;
  await page.route("**/api/**", (route) => {
    const r = route.request(), path = new URL(r.url()).pathname;
    if (path === "/api/login") {
      inside = r.postDataJSON().password === "richtig";
      return route.fulfill(inside ? { status: 204 } : { status: 401, json: { detail: "Das Passwort stimmt nicht" } });
    }
    if (path === "/api/logout") { inside = false; return route.fulfill({ status: 204 }); }
    if (!inside) return route.fulfill({ status: 401, json: { detail: "Nicht angemeldet" } });
    return route.fulfill({ json: path === "/api/session" ? { login: true } : [] });
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/, { timeout: 30_000 });
  await page.getByLabel("Passwort").fill("falsch");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByText("Das Passwort stimmt nicht")).toBeVisible();
  await page.getByLabel("Passwort").fill("richtig");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.getByText("Noch keine Projekte.")).toBeVisible();
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

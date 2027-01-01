import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

// The service worker would send the booking past the routes below, as it should.
test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
  await page.request.post("/api/v1/onboarding", { headers: { Origin: baseURL! }, data: { idempotencyKey: crypto.randomUUID(), startsOn: "2026-01-01" } });
});

test("a stamp waits on the device when the sign-in has ended", async ({ page }) => {
  await page.route("**/api/v1/clock", (route) => route.request().method() === "POST" ? route.fulfill({ status: 401, json: { error: "Nicht angemeldet." } }) : route.fallback());
  await page.goto("/");
  await page.getByRole("button", { name: /^(Kommen|Gehen)/ }).first().click();
  await expect(page.getByText(/^Deine Anmeldung ist abgelaufen/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("1 Buchung(en) warten auf die Übertragung.")).toBeVisible();
});

test("a stamp survives closing the app before the server has answered", async ({ page }) => {
  await page.route("**/api/v1/clock", (route) => route.request().method() === "POST" ? new Promise(() => undefined) : route.fallback());
  await page.goto("/");
  const request = page.waitForRequest((item) => item.url().endsWith("/api/v1/clock") && item.method() === "POST");
  await page.getByRole("button", { name: /^(Kommen|Gehen)/ }).first().click();
  await request;
  await page.reload();
  await expect(page.getByText("1 Buchung(en) warten auf die Übertragung.")).toBeVisible();
});

test("a stamp that arrived does not look lost when the page cannot be updated", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: /^(Kommen|Gehen)/ }).first();
  await expect(button).toBeEnabled();
  await page.route("**/api/v1/clock", (route) => route.request().method() === "POST" ? route.fulfill({ json: { success: true } }) : route.abort());
  await button.click();
  await expect(page.getByText("Deine Buchung ist gespeichert.")).toBeVisible();
  await expect(page.getByText(/^Die Anzeige konnte nicht aktualisiert werden/)).toBeVisible();
  await expect(page.getByText(/fetch/i)).toHaveCount(0);
});

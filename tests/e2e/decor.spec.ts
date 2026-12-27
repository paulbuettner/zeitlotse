import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("decoration follows the day, stays out of the way and respects reduced motion", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  const headers = { Origin: baseURL! };
  await page.request.post("/api/v1/admin/setup", { headers, data: {} });
  await page.request.post("/api/v1/onboarding", { headers, data: { idempotencyKey: crypto.randomUUID(), startsOn: "2026-01-01" } });
  await page.setViewportSize({ width: 390, height: 800 });
  const pictures: string[] = [];
  page.on("response", (response) => { if (response.url().includes("/decor/")) pictures.push(response.status() + " " + new URL(response.url()).pathname); });
  for (const [day, decor] of [["2027-07-10", "summer"], ["2027-12-24", "christmas"]]) {
    await page.clock.setFixedTime(day + "T10:00:00Z");
    await page.goto("/");
    await expect(page.locator(`[data-decor="${decor}"]`)).toBeVisible();
    await expect.poll(() => pictures).toContain(`200 /decor/${decor}.svg`);
  }
  const fall = page.locator(".zeit-mobile-header .zeit-decor-fall");
  await expect(fall).toBeVisible();
  expect((await fall.boundingBox())!.height).toBeLessThan(80);
  await page.getByRole("button", { name: "Abmelden" }).click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(fall).toBeHidden();
});

test("pages before signing in show a landscape behind a usable form", async ({ page }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await page.clock.setFixedTime("2027-10-31T10:00:00Z");
  const scene = page.waitForResponse((response) => response.url().endsWith("/decor/scene-halloween.svg"));
  await page.goto("/login");
  expect((await scene).status()).toBe(200);
  await expect(page.locator('.zeit-login-page[data-decor="halloween"] .zeit-decor-fall')).toBeVisible();
  await page.getByRole("button", { name: "Anmelden", exact: true }).click({ trial: true });
  await page.getByRole("link", { name: "Passwort vergessen?" }).click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto("/reset-password");
  await expect(page.locator('.zeit-login-page[data-decor="halloween"]')).toBeVisible();
});

test("pictures move, except with reduced motion", async ({ page }) => {
  await page.goto("/login");
  // Above the page and outside of React, which would remove it again.
  await page.evaluate(() => document.documentElement.insertAdjacentHTML("beforeend", '<div data-decor="newyear" style="position:fixed;inset:0;z-index:99;background:var(--background)"><div class="zeit-panel" style="margin:60px;height:60px"></div></div>'));
  const frames = async (reducedMotion: "reduce" | "no-preference") => {
    await page.emulateMedia({ reducedMotion });
    await page.waitForTimeout(500);
    const clip = { x: 0, y: 40, width: page.viewportSize()!.width, height: 24 };
    const first = await page.screenshot({ clip });
    await page.waitForTimeout(700);
    return first.equals(await page.screenshot({ clip }));
  };
  expect(await frames("no-preference")).toBe(false);
  expect(await frames("reduce")).toBe(true);
});

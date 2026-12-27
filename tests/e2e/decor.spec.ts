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

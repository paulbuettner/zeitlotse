import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

const { viewport, userAgent, isMobile, hasTouch } = devices["iPhone SE"];
test.use({ viewport, userAgent, isMobile, hasTouch });

for (const [area, heading] of [["/settings", "Einstellungen"], ["/admin", "Administration"]] as const) {
  test("every topic of " + area + " opens from the overview and leads back", async ({ page, baseURL }) => {
    test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
    test.setTimeout(90_000);
    await signIn(page, baseURL!);
    await page.goto(area);
    const topics = page.locator(`.zeit-menu a[href^="${area}/"]:not([href$="/setup"])`);
    const links = await topics.evaluateAll((all) => all.map((link) => ({ href: link.getAttribute("href")!, title: link.querySelector("strong")!.textContent! })));
    expect(links.length).toBeGreaterThan(8);
    for (const { href, title } of links) {
      await page.goto(href);
      // One heading, not repeated by the section below it, and something under it.
      await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(1);
      await expect(page.locator("main section").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), href).toBe(true);
    }
    await page.getByRole("link", { name: "← " + heading }).click();
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    expect((await page.request.get(area + "/gibt-es-nicht")).status()).toBe(404);
  });
}

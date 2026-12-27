import { devices, expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

for (const [device, steps] of [["Pixel 7", /drei Punkte/], ["iPhone SE", /Teilen/]] as const) {
  const { viewport, userAgent, isMobile, hasTouch } = devices[device];
  test.describe(device, () => {
    test.use({ viewport, userAgent, isMobile, hasTouch });

    test("the app can be added to the home screen", async ({ page, baseURL }) => {
      test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
      await signIn(page, baseURL!);
      await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
      await page.request.post("/api/v1/onboarding", { headers: { Origin: baseURL! }, data: { idempotencyKey: crypto.randomUUID(), startsOn: "2026-01-01" } });
      await page.goto("/");
      const hint = page.getByRole("region", { name: "Zeitlotse zum Home-Bildschirm hinzufügen?" });
      await expect(page.getByRole("button", { name: /^(Kommen|Gehen)/ })).toBeEnabled();
      await expect(hint).toBeVisible({ visible: device === "iPhone SE" });
      if (device === "iPhone SE") {
        await hint.getByRole("button", { name: "Nicht mehr anzeigen" }).click();
        await page.reload();
        await expect(page.getByRole("button", { name: /^(Kommen|Gehen)/ })).toBeEnabled();
        await expect(hint).toBeHidden();
      }
      await page.goto("/settings/install");
      const section = page.locator("#install");
      const button = section.getByRole("button", { name: "Zum Startbildschirm hinzufügen" });
      // Chromium may offer its own dialog here as well.
      await page.evaluate(() => { delete (window as { zeitlotseInstall?: Event }).zeitlotseInstall; });
      await button.click();
      await expect(section.getByRole("status")).toHaveText(steps);

      await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
        prompt: async () => undefined, userChoice: Promise.resolve({ outcome: "accepted" }),
      })));
      await button.click();
      await expect(page.getByText("Zeitlotse wird installiert.")).toBeVisible();
    });
  });
}

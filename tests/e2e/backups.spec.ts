import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test.use({ viewport: { width: 390, height: 1400 }, serviceWorkers: "block" });

test("an administrator selects old backups and deletes them", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
  // The service on the server is missing here, so its answers are made up.
  let backups = [
    { name: "zeitlotse-20260103T031500Z.dump.gpg", createdAt: "2026-01-03T03:15:00Z", bytes: 2_500_000 },
    { name: "zeitlotse-update-20260102T100000Z.dump.gpg", createdAt: "2026-01-02T10:00:00Z", bytes: 2_400_000 },
    { name: "zeitlotse-20260102T031500Z.dump.gpg", createdAt: "2026-01-02T03:15:00Z", bytes: 900 },
  ];
  let job = "idle";
  const sent: unknown[] = [];
  await page.route("**/api/v1/admin/backups", async (route) => {
    if (route.request().method() === "DELETE") {
      sent.push(route.request().postDataJSON());
      job = "requested";
    } else if (job === "requested") {
      backups = backups.slice(0, 1);
      job = "success";
    }
    await route.fulfill({ json: { automatic: true, lastAt: "2026-01-03T03:15:00Z", overdue: false, backups, job, jobAt: job === "idle" ? null : "2026-01-03T09:00:00Z" } });
  });
  await page.goto("/admin/backups");
  const section = page.locator("#backups");
  const boxes = section.getByRole("checkbox");
  await expect(boxes).toHaveCount(3);
  // The newest one always stays.
  await expect(boxes.first()).toBeDisabled();
  await boxes.nth(1).check();
  await boxes.nth(2).check();
  await section.getByLabel(/Passwort/).fill("E2E-Passwort-fuer-Tests-1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  page.once("dialog", (dialog) => { expect(dialog.message()).toContain("2 Backups endgültig löschen"); void dialog.accept(); });
  await section.getByRole("button", { name: "Ausgewählte löschen (2)" }).click();
  await expect(section.getByText("Der letzte Auftrag war erfolgreich.")).toBeVisible({ timeout: 10_000 });
  await expect(boxes).toHaveCount(1);
  expect(sent).toEqual([{ currentPassword: "E2E-Passwort-fuer-Tests-1", names: ["zeitlotse-update-20260102T100000Z.dump.gpg", "zeitlotse-20260102T031500Z.dump.gpg"] }]);
});

import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test.use({ viewport: { width: 390, height: 1400 }, serviceWorkers: "block" });

test("an administrator writes to a single account", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
  // Made up, because an ntfy topic would disturb the tests that share this account.
  const sent: Array<Record<string, unknown>> = [];
  await page.route("**/api/v1/admin/messages", async (route) => {
    if (route.request().method() === "POST") sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { mailReady: false, messages: sent.map(({ id, title, channels }) => ({ id, title, channels, createdAt: "2026-01-03T09:00:00Z", recipients: 1, sent: 1, waiting: 0, failed: 0 })) } });
  });
  await page.goto("/admin");
  const section = page.locator("#messages");
  await section.getByLabel("Betreff").fill("Wartung heute Abend");
  await section.getByRole("textbox", { name: "Nachricht" }).fill("Zeitlotse ist ab 18 Uhr kurz nicht erreichbar.");
  // Without a mail server there is nothing to choose.
  await expect(section.getByLabel("E-Mail")).toBeDisabled();
  await section.getByLabel("Push").uncheck();
  await section.getByLabel("ntfy").check();
  await section.getByLabel("Einzelne Konten").check();
  await section.getByText("(du)").click();
  await section.getByLabel(/Passwort/).fill("E2E-Passwort-fuer-Tests-1");
  await section.getByRole("button", { name: "Nachricht verschicken" }).click();
  await expect(section.getByRole("status")).toContainText("an 1 Konto.");
  await expect(section.getByRole("listitem").first()).toContainText("Wartung heute Abend");
  await expect(section.getByLabel("Betreff")).toHaveValue("");
  expect(sent).toEqual([expect.objectContaining({ channels: ["ntfy"], userIds: [expect.any(String)], title: "Wartung heute Abend" })]);
});

import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { signIn } from "./sign-in";

test.use({ viewport: { width: 390, height: 1400 }, serviceWorkers: "block" });

test("an administrator finds, locks and deletes an account", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.request.post("/api/v1/admin/setup", { headers: { Origin: baseURL! }, data: {} });
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.pathname = "/zeitlotse_e2e";
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  const id = randomUUID();
  const code = (id.slice(0, 4) + "-" + id.slice(4, 8)).toUpperCase();
  try {
    await db.query("INSERT INTO app_users (id, name, email, email_verified) VALUES ($1, 'Kim Beispiel', $2, true)", [id, id + "@example.test"]);
    await page.goto("/admin/users");
    // Typed without the hyphen and in lower case.
    await page.getByLabel("Kennung suchen").fill(id.slice(0, 8));
    const account = page.locator("#users").getByRole("listitem");
    await expect(account).toHaveCount(1);
    await expect(account).toContainText(code);

    const manage = account.getByRole("button", { name: "Konto " + code + " verwalten" });
    await manage.click();
    await account.getByRole("button", { name: "Sperren" }).click();
    await expect(account.getByLabel("Dein aktuelles Passwort")).toHaveCount(0);
    await account.getByRole("button", { name: "Sperren" }).click();
    await expect(page.getByRole("status")).toContainText("gesperrt");
    await expect(account).toContainText("Gesperrt");

    await manage.click();
    await account.getByRole("button", { name: "Löschen" }).click();
    // Cancelling changes nothing.
    await account.getByRole("button", { name: "Abbrechen" }).click();
    await account.getByRole("button", { name: "Löschen" }).click();
    await account.getByLabel("Dein aktuelles Passwort").fill("falsches-Passwort-1");
    await account.getByRole("button", { name: "Löschen" }).click();
    await expect(page.getByRole("status")).toContainText("Passwort ist falsch");
    await account.getByLabel("Dein aktuelles Passwort").fill("E2E-Passwort-fuer-Tests-1");
    await account.getByRole("button", { name: "Löschen" }).click();
    await expect(page.getByRole("status")).toContainText("gelöscht");
    await expect(account).toContainText("Kein Konto mit dieser Kennung gefunden.");
    expect((await db.query("SELECT 1 FROM app_users WHERE id = $1", [id])).rowCount).toBe(0);
  } finally {
    await db.query("DELETE FROM app_users WHERE id = $1", [id]);
    await db.end();
  }
});

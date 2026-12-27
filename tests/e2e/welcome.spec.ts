import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("the setup asks about vocational school only for apprentices", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.goto("/welcome");
  const next = page.getByRole("button", { name: "Weiter", exact: true });
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await next.click();
  await page.getByText("Nicht eintragen", { exact: true }).click();
  await next.click();

  await expect(page.getByText("Bist du Azubi?")).toBeVisible();
  const question = page.getByText("Gehst du an festen Wochentagen zur Berufsschule?");
  await expect(question).toBeHidden();
  await page.getByRole("radio", { name: /^Ja Ich mache/ }).check({ force: true });
  await expect(question).toBeVisible();
  await page.getByRole("radio", { name: /^Ja, jede Woche/ }).check({ force: true });
  await expect(page.getByText("Schultage", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: /^Nein Weiter/ }).check({ force: true });
  await expect(question).toBeHidden();

  // Answers given before are ignored, so school is not suggested either.
  await next.click();
  await expect(page.getByRole("checkbox", { name: /^Urlaub/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /^Berufsschule/ })).not.toBeChecked();
  // What is suggested depends on whether the shared account has been set up already.
  const all = await page.getByRole("checkbox").all();
  expect(all).toHaveLength(9);
  for (const box of all) await box.uncheck();
  await next.click();
  await expect(page.getByText("Bitte wähle mindestens eine Art.")).toBeVisible();
  for (const name of [/^Krankheit/, /^Urlaub/, /^Feiertag/]) await page.getByRole("checkbox", { name }).check();
  await next.click();
  await expect(page.getByLabel("Arbeitgeber (optional)")).toBeVisible();
  await expect(page.getByLabel("Personalnummer (optional)")).toBeVisible();
  // Another test may have given the shared account an entitlement already.
  const vacation = page.getByLabel("Urlaubstage pro Jahr");
  if (await vacation.count()) {
    await page.getByLabel(/noch übrig$/).fill("12,5");
    await next.click();
    await expect(page.getByText("Bitte gib auch deine Urlaubstage pro Jahr an.")).toBeVisible();
    await vacation.fill("30");
    await next.click();
    await expect(page.getByText(/^30 Tage pro Jahr, \d{4} noch 12,5 übrig$/)).toBeVisible();
  } else await next.click();
  await expect(page.getByText("Ausbildung", { exact: true })).toBeVisible();
  await expect(page.getByText("Urlaub, Krankheit, Feiertag", { exact: true })).toBeVisible();
});

test("the installation asks who runs it as soon as others may register", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  await signIn(page, baseURL!);
  await page.goto("/admin/setup");
  const next = page.getByRole("button", { name: "Weiter", exact: true });
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await next.click();
  for (const [label, text] of [["Mailserver (SMTP)", "mail.example.com"], ["Benutzername", "zeit"], ["Passwort", "geheim"], ["Absender", "zeit@example.com"]]) await page.getByLabel(label, { exact: true }).fill(text);
  await next.click();
  await page.getByRole("checkbox", { name: /^Feiertage und besondere Tage/ }).uncheck();
  await next.click();
  const question = page.getByRole("heading", { name: "Angaben für die Datenschutzseite" });
  await expect(question).toBeHidden();
  await page.getByRole("radio", { name: /^Alle, die die Adresse kennen/ }).check({ force: true });
  await expect(question).toBeVisible();
  // Nothing of it is required here, and nothing is saved before the last step.
  await next.click();
  await expect(page.getByText("Jahreszeiten", { exact: true })).toBeVisible();
});

import { expect, test } from "@playwright/test";
import { signIn } from "./sign-in";

test("the guide opens before and after signing in and all its links work", async ({ page, baseURL }) => {
  test.skip(!process.env.TEST_DATABASE_URL, "Braucht TEST_DATABASE_URL.");
  test.setTimeout(90_000);
  await page.goto("/login");
  await page.getByRole("link", { name: "Anleitung" }).click();
  await expect(page.getByRole("heading", { name: "Anleitung", exact: true })).toBeVisible();
  await page.getByText("Kommen, Pause und Gehen", { exact: true }).click();
  await expect(page.getByText("Tippe zum Feierabend auf „Gehen“.")).toBeVisible();

  await signIn(page, baseURL!);
  await page.goto("/settings");
  await page.locator('.zeit-menu a[href="/help"]').click();
  await expect(page.getByRole("heading", { name: "Anleitung", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" }).first()).toBeVisible();
  const links = await page.locator("main details a").evaluateAll((all) => [...new Set(all.map((link) => link.getAttribute("href")!))]);
  expect(links.length).toBeGreaterThan(10);
  for (const href of links) expect((await page.request.get(href)).status(), href).toBe(200);
});

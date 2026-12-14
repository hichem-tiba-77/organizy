import { expect, test } from "@playwright/test";

test.describe("smoke", { tag: "@desktop" }, () => {
  test("Home loads with the seeded spaces", async ({ page }) => {
    await page.goto("/");
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: /^Good (morning|afternoon|evening|night)/ })).toBeVisible();
    // Seeded by `seed base`: the English Coffee task (overdue in the sandbox).
    await expect(page.getByText("English Coffee").first()).toBeVisible();
  });
});

test.describe("login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a wrong password shows an error, no session", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel("Password", { exact: true }).fill("definitely-wrong");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});

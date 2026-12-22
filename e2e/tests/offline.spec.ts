import { expect, test, type Page } from "@playwright/test";

import { api, uniq } from "./helpers";

/**
 * Offline reading: after one online visit the app opens and shows its last data
 * with no network at all (service worker + saved query cache).
 */

/** The app has stored its pages and data for offline use. */
async function readyForOffline(page: Page, extra: string[] = []) {
  await expect
    .poll(
      () =>
        page.evaluate(async (extra) => {
          const names = (await caches.keys()).filter((n) => n.startsWith("organizy-pages"));
          if (!names.length || !navigator.serviceWorker.controller) return false;
          const cache = await caches.open(names[0]);
          const stored = (await cache.keys()).map((r) => new URL(r.url).pathname);
          return ["/", "/today", "/ideas", "/people", "/spaces", ...extra].every((p) => stored.includes(p));
        }, extra),
      { timeout: 30_000, message: "the service worker stored the main pages" },
    )
    .toBe(true);
}

const banner = (page: Page) => page.getByRole("status").filter({ hasText: "Offline: showing your last data" });

test.describe("offline reading", { tag: "@desktop" }, () => {
  test.afterEach(async ({ context }) => context.setOffline(false));

  test("Home, Today and a person still show after a reload with no network", async ({ page, context }) => {
    const person = await api(page).post("/api/people", { full_name: uniq("Offline person") });
    try {
      await page.goto(`/people/${person.id}`);
      await expect(page.getByRole("heading", { name: person.full_name })).toBeVisible();
      await readyForOffline(page, [`/people/${person.id}`]);
      await page.goto("/today");
      await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
      await page.goto("/");
      await expect(page.getByText("English Coffee").first()).toBeVisible();
      await page.waitForTimeout(2_000); // the cache is written at most once a second

      await context.setOffline(true);
      await page.reload();
      await expect(page.getByText("English Coffee").first()).toBeVisible();
      await expect(banner(page)).toBeVisible();

      await page.goto("/today");
      await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
      await expect(banner(page)).toBeVisible();

      await page.goto(`/people/${person.id}`);
      await expect(page.getByRole("heading", { name: person.full_name })).toBeVisible();

      // A page never opened: a clear message, not the browser's error page.
      await page.goto("/people/00000000-0000-4000-8000-000000000000");
      await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Try again" })).toBeVisible();
      await page.getByRole("link", { name: "Open Home" }).click();
      await expect(page.getByText("English Coffee").first()).toBeVisible();

      await context.setOffline(false);
      await expect(banner(page)).toBeHidden({ timeout: 15_000 });
    } finally {
      await api(page).del(`/api/people/${person.id}`);
    }
  });

  test("moving between the main screens works offline, even ones not opened before", async ({ page, context }) => {
    await page.goto("/");
    await expect(page.getByText("English Coffee").first()).toBeVisible();
    await readyForOffline(page);
    await page.waitForTimeout(8_000); // the background copy of the other screens

    const people = (await api(page).get("/api/people")) as { full_name: string }[];
    await context.setOffline(true);
    for (const [path, title] of [
      ["People", "People"],
      ["Today", "Today"],
      ["Spaces", "Spaces"],
    ]) {
      const link = page.getByRole("link", { name: path, exact: true }).first();
      if (!(await link.isVisible())) continue; // the desktop sidebar has no Spaces link
      await link.click();
      await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      if (path === "People") await expect(page.getByText(people[0].full_name).first()).toBeVisible();
    }
  });

  test("logging out removes the saved data from the device", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const { sandboxPassword } = await import("../global-setup");
    await page.goto("/login");
    await page.getByLabel("Password", { exact: true }).fill(sandboxPassword());
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("English Coffee").first()).toBeVisible();
    const savedBytes = () =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open("keyval-store");
            open.onsuccess = () => {
              const db = open.result;
              if (!db.objectStoreNames.contains("keyval")) return resolve(0);
              const all = db.transaction("keyval").objectStore("keyval").get("organizy:query-cache");
              all.onsuccess = () => {
                resolve(all.result ? (JSON.parse(all.result).clientState.queries as unknown[]).length : 0);
                db.close();
              };
            };
          }),
      );
    await expect.poll(savedBytes).toBeGreaterThan(0);
    const phone = page.viewportSize()!.width < 1024;
    if (phone) await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.waitForTimeout(1_500); // a late write must not bring it back
    expect(await savedBytes()).toBe(0);
    await context.close();
  });
});

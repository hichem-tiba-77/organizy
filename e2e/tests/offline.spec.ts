import { expect, test, type Page } from "@playwright/test";

import { api, uniq } from "./helpers";

/**
 * Offline reading: after one online visit the app opens and shows its last data
 * with no network at all (service worker + saved query cache).
 */

/** The app has stored its pages and data for offline use. */
async function readyForOffline(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const names = (await caches.keys()).filter((n) => n.startsWith("organizy-pages"));
          if (!names.length || !navigator.serviceWorker.controller) return false;
          const cache = await caches.open(names[0]);
          const stored = (await cache.keys()).map((r) => new URL(r.url).pathname);
          return ["/", "/today", "/ideas", "/people", "/spaces", "/people/_", "/spaces/_"].every((p) => stored.includes(p));
        }),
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
      await readyForOffline(page);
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

      // A person never opened: the page says so instead of failing.
      await page.goto("/people/00000000-0000-4000-8000-000000000000");
      await expect(page.getByText("nothing is saved for this page yet").or(page.getByText("Some of this page wasn’t downloaded")).first()).toBeVisible();

      // An address the app doesn't have: our own offline page, with a way back.
      await page.goto("/nowhere");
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

test.describe("offline changes", { tag: "@desktop" }, () => {
  test.afterEach(async ({ context }) => context.setOffline(false));

  test("check a step, add a task with a step, reload, reconnect: the server has all of it once", async ({ page, context }) => {
    const spaces = (await api(page).get("/api/spaces")) as { id: string; name: string }[];
    const space = spaces.find((s) => s.name === "Career") ?? spaces[0];
    const old = await api(page).post("/api/tasks", { space_id: space.id, title: uniq("Offline old") });
    await api(page).post(`/api/tasks/${old.id}/steps`, { title: "First" });
    await api(page).post(`/api/tasks/${old.id}/steps`, { title: "Second" });
    const title = uniq("Offline new");
    const mine = async () =>
      ((await api(page).get(`/api/tasks?space_id=${space.id}`)) as { id: string; title: string }[]).filter((t) => t.title === title);
    try {
      await page.goto(`/spaces/${space.id}?task=${old.id}`);
      await expect(page.getByRole("checkbox", { name: "Check First" })).toBeVisible();
      await readyForOffline(page);
      await page.waitForTimeout(2_000);

      await context.setOffline(true);
      await page.getByRole("checkbox", { name: "Check First" }).click();
      await expect(page.getByRole("checkbox", { name: "Uncheck First" })).toBeVisible();
      await expect(page.getByText("1 change waiting to sync.")).toBeAttached();
      await page.goto(`/spaces/${space.id}`);

      await expect(page.getByText("1 change waiting to sync.")).toBeVisible();

      // Add a task, open it from the toast, give it a step.
      if (page.viewportSize()!.width < 1024) await page.getByRole("button", { name: "Quick add", exact: true }).click();
      else await page.keyboard.press("n");
      await page.getByRole("textbox", { name: "Task title" }).fill(title);
      await page.keyboard.press("Enter");
      await page.locator("[data-sonner-toast]").filter({ hasText: "Task added" }).getByRole("button", { name: "Open" }).click();
      const panel = page.getByRole("dialog").filter({ hasText: title });
      await panel.getByPlaceholder(/add a step/i).fill("Offline step");
      await page.keyboard.press("Enter");
      await panel.getByRole("checkbox", { name: "Check Offline step" }).click();
      await expect(page.getByText("4 changes waiting to sync.")).toBeAttached();

      // Closed and opened again, still offline: nothing is lost.
      await page.goto(`/spaces/${space.id}`);
      await expect(page.getByText("4 changes waiting to sync.")).toBeVisible();
      await expect(page.getByText(title).first()).toBeVisible();
      expect(await mine()).toEqual([]);

      await context.setOffline(false);
      await expect(page.getByText("Synced 4 changes")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText("waiting to sync")).toHaveCount(0);
      expect((await api(page).get(`/api/tasks/${old.id}`)).progress).toBe(50);
      const added = await mine();
      expect(added).toHaveLength(1);
      const task = await api(page).get(`/api/tasks/${added[0].id}`);
      expect(task).toMatchObject({ progress: 100, status: "done", steps_total: 1 });
    } finally {
      await context.setOffline(false);
      for (const t of [old, ...(await mine())]) await api(page).del(`/api/tasks/${t.id}`);
    }
  });

  test("a person's contacts and a new space with a task are saved offline", async ({ page, context }) => {
    const person = await api(page).post("/api/people", { full_name: uniq("Offline contact") });
    const [spaceName, department, title] = [uniq("Sp"), uniq("Dep"), uniq("In new space")];
    const mine = async () => ((await api(page).get("/api/spaces")) as { id: string; name: string }[]).filter((s) => s.name === spaceName);
    try {
      await page.goto(`/people/${person.id}`);
      await expect(page.getByRole("heading", { name: person.full_name })).toBeVisible();
      await readyForOffline(page);
      await page.waitForTimeout(8_000); // the other screens are saved in the background
      await context.setOffline(true);

      await page.getByRole("button", { name: "Edit contacts" }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("button", { name: "Email", exact: true }).click();
      await sheet.getByRole("textbox", { name: "Email" }).fill("offline@example");
      await sheet.getByRole("button", { name: "Save" }).click();
      // Said now, not at the sync, when the typed text would be gone.
      await expect(page.getByText(/is not an email address/)).toBeVisible();
      await sheet.getByRole("textbox", { name: "Email" }).fill("offline@example.com");
      await sheet.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Contacts saved")).toBeVisible();
      await expect(page.getByText("offline@example.com").first()).toBeVisible();

      await page.goto("/spaces");
      await page.getByRole("button", { name: "New space" }).click();
      await page.getByRole("dialog").getByRole("textbox").first().fill(spaceName);
      await page.getByRole("button", { name: "Create space" }).click();
      await expect(page.getByRole("heading", { name: new RegExp(spaceName) })).toBeVisible();
      await page.getByRole("button", { name: "Department", exact: true }).click();
      await page.getByRole("textbox", { name: "New department name" }).fill(department);
      await page.keyboard.press("Enter");
      await expect(page.getByText(`“${department}” added`)).toBeVisible();
      await page.keyboard.press("Escape");
      if (page.viewportSize()!.width < 1024) await page.getByRole("button", { name: "Quick add", exact: true }).click();
      else await page.keyboard.press("n");
      await page.getByRole("textbox", { name: "Task title" }).fill(title);
      await page.keyboard.press("Enter");
      await expect(page.getByText(title).first()).toBeVisible();
      await expect(page.getByText("needs a connection")).toHaveCount(0);

      await context.setOffline(false);
      await expect(page.getByText("Synced 4 changes")).toBeVisible({ timeout: 20_000 });
      const saved = await api(page).get(`/api/people/${person.id}`);
      expect(saved.contacts.map((c: { value: string }) => c.value)).toEqual(["offline@example.com"]);
      const [space, ...more] = await mine();
      expect(more).toEqual([]);
      const full = await api(page).get(`/api/spaces/${space.id}`);
      expect(full.departments.map((d: { name: string }) => d.name)).toEqual([department]);
      const tasks = await api(page).get(`/api/tasks?space_id=${space.id}`);
      expect(tasks.map((t: { title: string }) => t.title)).toEqual([title]);
    } finally {
      await context.setOffline(false);
      await api(page).del(`/api/people/${person.id}`);
      for (const s of await mine()) await api(page).del(`/api/spaces/${s.id}`);
    }
  });

  test("a person added offline is in the list and has a page at once", async ({ page, context }) => {
    const name = uniq("Offline friend");
    await page.goto("/people");
    await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
    await readyForOffline(page);
    await page.waitForTimeout(8_000); // the people list is saved in the background
    await context.setOffline(true);
    await page.getByRole("button", { name: "Person", exact: true }).click();
    await page.getByRole("dialog").getByLabel(/name/i).first().fill(name);
    await page.keyboard.press("Enter");
    // The app opens the new person's page by itself: wait for it, or it would
    // take the place of the list opened next.
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await page.goto("/people");
    await page.getByRole("link", { name: new RegExp(name) }).first().click();
    await expect(page.getByRole("heading", { name })).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(/^Synced \d+ change/)).toBeVisible({ timeout: 20_000 });
    const people = (await api(page).get(`/api/people?q=${encodeURIComponent(name)}`)) as { id: string }[];
    expect(people).toHaveLength(1);
    await api(page).del(`/api/people/${people[0].id}`);
  });

  test("a change the server refuses is dropped with one message", async ({ page, context }) => {
    const spaces = (await api(page).get("/api/spaces")) as { id: string }[];
    const task = await api(page).post("/api/tasks", { space_id: spaces[0].id, title: uniq("Gone task") });
    await api(page).post(`/api/tasks/${task.id}/steps`, { title: "Only" });
    await page.goto(`/spaces/${spaces[0].id}?task=${task.id}`);
    await expect(page.getByRole("checkbox", { name: "Check Only" })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("checkbox", { name: "Check Only" }).click();
    await expect(page.getByText("1 change waiting to sync.")).toBeAttached();
    await api(page).del(`/api/tasks/${task.id}`); // meanwhile, on another device
    await context.setOffline(false);
    await expect(page.getByText("1 change couldn’t be saved")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("waiting to sync")).toHaveCount(0);
  });
});

test("a deleted task stays deleted when the page is reloaded at once", { tag: "@desktop" }, async ({ page }) => {
  const [space] = (await api(page).get("/api/spaces")) as { id: string }[];
  const task = await api(page).post("/api/tasks", { space_id: space.id, title: uniq("Gone") });
  try {
    await page.goto(`/spaces/${space.id}?task=${task.id}`);
    const panel = page.getByRole("dialog");
    await panel.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByText("Task deleted")).toBeVisible();
    await page.reload();
    await expect.poll(async () => (await page.request.get(`/api/tasks/${task.id}`)).status(), { timeout: 15_000 }).toBe(404);
    await page.goto(`/spaces/${space.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(task.title)).toHaveCount(0);
  } finally {
    await api(page).del(`/api/tasks/${task.id}`);
  }
});

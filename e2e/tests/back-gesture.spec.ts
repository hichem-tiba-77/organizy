import { expect, test, type Page } from "@playwright/test";

import { api, uniq } from "./helpers";

/**
 * The Android back gesture (SPEC "Phone": the back gesture closes sheets and
 * panels), on the phone.
 *
 * How Back is emulated here, and why not a plain Escape:
 * - Sheets, menus and popovers close through the browser's CloseWatcher
 *   (frontend/src/lib/back-to-close.ts). On Android the gesture sends a "close
 *   request" to the newest watcher; with no watcher left, it goes back in
 *   history. It never sends a keydown.
 * - Escape also sends a close request, but Radix (dialogs, menus) catches the
 *   Escape keydown first and cancels it, so a plain Escape would pass even if
 *   back-to-close were broken.
 * - So this file stops Escape keydowns before any page script sees them (the
 *   event is not cancelled, so Chrome still turns it into a close request) and
 *   counts the live CloseWatchers. `androidBack()` then does what the gesture
 *   does: close the top watcher, or go back in history when there is none.
 *
 * Nothing here should create data; afterEach still sweeps anything named with
 * this test's uniq() names, in case a Back press saved a draft by mistake.
 */

type Hit = { id: string; title: string };
type Search = Record<"tasks" | "spaces" | "people" | "ideas", Hit[]>;

let names: string[] = [];
const nameFor = (label: string) => {
  const name = uniq(label);
  names.push(name);
  return name;
};

/** Items whose title is exactly one of this test's names. */
async function leftovers(page: Page, name: string): Promise<Search> {
  const res = (await api(page).get(`/api/search?q=${encodeURIComponent(name)}&limit=20`)) as Search;
  const mine = (h: Hit) => h.title === name;
  return {
    tasks: res.tasks.filter(mine),
    spaces: res.spaces.filter(mine),
    people: res.people.filter(mine),
    ideas: res.ideas.filter(mine),
  };
}

async function expectNothingNamed(page: Page, name: string) {
  const found = await leftovers(page, name);
  expect(found).toEqual({ tasks: [], spaces: [], people: [], ideas: [] });
}

test.beforeEach(async ({ page }) => {
  names = [];
  await page.addInitScript(() => {
    // Escape reaches only the CloseWatcher, like the gesture (see above).
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") e.stopImmediatePropagation();
      },
      true,
    );
    type W = { addEventListener: EventTarget["addEventListener"]; destroy(): void };
    const Native = (window as unknown as { CloseWatcher?: new () => W }).CloseWatcher;
    if (!Native) return;
    let live = 0;
    class Counted extends Native {
      #alive = true;
      constructor() {
        super();
        live++;
        this.addEventListener("close", () => this.#end());
      }
      #end() {
        if (this.#alive) live--;
        this.#alive = false;
      }
      destroy() {
        this.#end();
        super.destroy();
      }
    }
    Object.defineProperty(window, "CloseWatcher", { value: Counted, configurable: true, writable: true });
    Object.defineProperty(window, "__closeWatchers", { get: () => live });
  });
});

test.afterEach(async ({ page }) => {
  const a = api(page);
  for (const name of names) {
    const found = await leftovers(page, name);
    for (const h of found.ideas) await a.del(`/api/ideas/${h.id}`);
    for (const h of found.tasks) await a.del(`/api/tasks/${h.id}`);
    for (const h of found.people) await a.del(`/api/people/${h.id}`);
    for (const h of found.spaces) await a.del(`/api/spaces/${h.id}`);
  }
  names = [];
});

/** One Android back gesture: closes the newest sheet/menu (CloseWatcher), or,
 * with none open, goes back in history. Says which one it did. */
async function androidBack(page: Page): Promise<"closed" | "navigated"> {
  const live = await page.evaluate(() => (window as unknown as { __closeWatchers?: number }).__closeWatchers);
  expect(live, "this browser has no CloseWatcher").not.toBeUndefined();
  if (live! > 0) {
    await page.keyboard.press("Escape");
    return "closed";
  }
  await page.goBack();
  return "navigated";
}

/** Opens `path` with Home behind it in history, so a stray history Back
 * would visibly leave the page. */
async function openWithHistory(page: Page, path: string, heading: string) {
  await page.goto("/");
  await page.goto(path);
  await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
}

const quickAddButton = (page: Page) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Quick add" });

test.describe("Android back gesture", () => {
  test("closes the New space sheet, stays on Spaces, creates nothing", async ({ page }) => {
    const name = nameFor("Back space");
    await openWithHistory(page, "/spaces", "Spaces");

    await page.getByRole("button", { name: "New space" }).click();
    const sheet = page.getByRole("dialog", { name: "New space" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Name").fill(name);

    // Something was typed: the first Back asks, and nothing is lost by it.
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet.getByText("Close without saving?")).toBeVisible();
    await sheet.getByRole("button", { name: "Keep editing" }).click();
    await expect(sheet.getByText("Close without saving?")).toBeHidden();
    // Asked again, a second Back means yes.
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet.getByText("Close without saving?")).toBeVisible();
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/spaces$/);
    await expect(page.getByRole("heading", { name: "Spaces", level: 1 })).toBeVisible();
    await expect(page.getByText(name)).toHaveCount(0);
    await expectNothingNamed(page, name);
  });

  test("closes the New person sheet, stays on People, creates nothing", async ({ page }) => {
    const name = nameFor("Back person");
    await openWithHistory(page, "/people", "People");

    await page.getByRole("button", { name: "Person", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "New person" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Full name").fill(name);
    await sheet.getByLabel("Email").fill("back.person@example.com");

    // Something was typed: the first Back asks, and nothing is lost by it.
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet.getByText("Close without saving?")).toBeVisible();
    await sheet.getByRole("button", { name: "Keep editing" }).click();
    await expect(sheet.getByText("Close without saving?")).toBeHidden();
    // Asked again, a second Back means yes.
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet.getByText("Close without saving?")).toBeVisible();
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
    await expect(page.getByText(name)).toHaveCount(0);
    await expectNothingNamed(page, name);
  });

  test("closes Quick add without leaving the page or adding the task", async ({ page }) => {
    const title = nameFor("Back quick add");
    await openWithHistory(page, "/people", "People");

    await quickAddButton(page).click();
    const sheet = page.getByRole("dialog", { name: "Quick add" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Task title").fill(title);

    expect(await androidBack(page)).toBe("closed");
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
    await expectNothingNamed(page, title);
  });

  test("a step's menu inside the task panel: first Back closes the menu, the next closes the panel", async ({
    page,
  }) => {
    const spaces = (await api(page).get("/api/spaces")) as { id: string; name: string }[];
    const space = spaces.find((s) => s.name === "Career") ?? spaces[0];
    const title = nameFor("Back panel");
    const step = uniq("Back step");
    const task = (await api(page).post("/api/tasks", { space_id: space.id, title })) as { id: string };
    await api(page).post(`/api/tasks/${task.id}/steps`, { title: step, weight: 1 });

    // The panel opens over any page (?task=); Spaces keeps this test
    // independent of Today's layout.
    await openWithHistory(page, "/spaces", "Spaces");
    await page.goto(`/spaces?task=${task.id}`);
    const panel = page.getByRole("dialog", { name: `Task: ${title}` });
    await expect(panel).toBeVisible();

    await panel.getByRole("button", { name: `More for ${step}` }).click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Delete step" })).toBeVisible();

    // Back 1: only the menu closes; the panel and its step stay.
    expect(await androidBack(page)).toBe("closed");
    await expect(menu).toBeHidden();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: `More for ${step}` })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`task=${task.id}`));

    // Back 2: no sheet left to close, so the gesture goes back in history,
    // which closes the panel (it lives in the URL, ?task=).
    expect(await androidBack(page)).toBe("navigated");
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/\/spaces$/);
    await expect(page.getByRole("heading", { name: "Spaces", level: 1 })).toBeVisible();

    // The step was neither deleted nor changed by the menu closing.
    const saved = (await api(page).get(`/api/tasks/${task.id}`)) as { steps: { title: string }[] };
    expect(saved.steps.map((s) => s.title)).toEqual([step]);
  });

  test("stacked: the person picker inside Quick add closes first, then the sheet", async ({ page }) => {
    const title = nameFor("Back stacked");
    await openWithHistory(page, "/people", "People");

    await quickAddButton(page).click();
    const sheet = page.getByRole("dialog", { name: "Quick add" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Task title").fill(title);
    await sheet.getByRole("button", { name: "More options" }).click();
    await sheet.getByRole("switch", { name: "Waiting on someone" }).click();
    await sheet.getByRole("radio", { name: "A person" }).click();
    await sheet.getByRole("button", { name: "Choose a person" }).click();
    const picker = page.getByRole("listbox", { name: "People" });
    await expect(picker).toBeVisible();

    // Back 1: the picker (the newest layer) closes; Quick add keeps its draft.
    expect(await androidBack(page)).toBe("closed");
    await expect(picker).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel("Task title")).toHaveValue(title);

    // Back 2: the sheet closes; still on People, nothing added.
    expect(await androidBack(page)).toBe("closed");
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible();
    await expectNothingNamed(page, title);
  });
});

import { expect, test, type Locator, type Page } from "@playwright/test";

import { api, todayISO, uniq } from "./helpers";

/**
 * Today (SPEC "4. Today") and recurring tasks (SPEC "5. Recurring tasks"),
 * on the phone. Data that isn't the point of a test is made through the API;
 * every task a test creates is deleted in afterEach (its pins and occurrences
 * go with it: ON DELETE CASCADE).
 */

type Task = {
  id: string;
  title: string;
  progress: number;
  steps: { id: string; title: string; done: boolean }[];
};
type Pin = { id: string; task_id: string; step_id: string | null; done: boolean };
type Agenda = {
  pins: Pin[];
  routine: { task_id: string; done: boolean }[];
};

// --- Helpers (local to this spec) ---------------------------------------------

/** Tasks created by the current test, deleted after it (pass or fail). */
let created: string[] = [];

async function careerSpaceId(page: Page): Promise<string> {
  const spaces = (await api(page).get("/api/spaces")) as { id: string; name: string }[];
  const space = spaces.find((s) => s.name === "Career") ?? spaces[0];
  return space.id;
}

async function createTask(page: Page, title: string, extra: Record<string, unknown> = {}): Promise<Task> {
  const task = (await api(page).post("/api/tasks", {
    space_id: await careerSpaceId(page),
    title,
    // High priority: the Plan sheet lists it under "High priority", not in the
    // capped "Everything else" group.
    priority: "high",
    ...extra,
  })) as Task;
  created.push(task.id);
  return task;
}

async function addStep(page: Page, taskId: string, title: string, weight = 1) {
  const res = (await api(page).post(`/api/tasks/${taskId}/steps`, { title, weight })) as { step: { id: string } };
  return res.step.id;
}

const getTask = async (page: Page, id: string) => (await api(page).get(`/api/tasks/${id}`)) as Task;
const agendaOf = async (page: Page, date: string) => (await api(page).get(`/api/agenda?date=${date}`)) as Agenda;

const pinned = (page: Page) => page.getByRole("region", { name: "Pinned" });
const routine = (page: Page) => page.getByRole("region", { name: "Routine" });
const dayChip = (page: Page, label: "Today" | "Tomorrow") =>
  page.getByRole("group", { name: "Day" }).getByRole("button", { name: new RegExp(`^${label}\\b`) });
/** The toast's Undo button (sonner renders toasts in a list region). */
const toastUndo = (page: Page, text: RegExp | string) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text }).getByRole("button", { name: "Undo" });

async function openToday(page: Page) {
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
}

test.beforeEach(() => {
  created = [];
});

test.afterEach(async ({ page }) => {
  for (const id of created) await api(page).del(`/api/tasks/${id}`);
  created = [];
});

// --- Flows ----------------------------------------------------------------------

test.describe("Today", () => {
  test("pin a task (Plan sheet) and a single step (task panel) to today", async ({ page }) => {
    const taskTitle = uniq("Pin task");
    const parentTitle = uniq("Step parent");
    const stepTitle = uniq("Pin step");
    await createTask(page, taskTitle);
    const parent = await createTask(page, parentTitle);
    await addStep(page, parent.id, stepTitle);

    // The task: Today → Plan → find it → Pin.
    await openToday(page);
    await page.getByRole("button", { name: /Plan( this day)?$/ }).first().click();
    const sheet = page.getByRole("dialog", { name: "Plan today" });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel("Find a task to pin").fill(taskTitle);
    await sheet.getByRole("button", { name: `Pin ${taskTitle}` }).click();
    await expect(sheet.getByRole("button", { name: `${taskTitle} pinned` })).toBeVisible();
    await page.keyboard.press("Escape"); // a close request, like Android back
    await expect(sheet).toBeHidden();

    // The step: open its task's panel → step menu → Pin to today.
    await page.goto(`/today?task=${parent.id}`);
    await page.getByRole("button", { name: `More for ${stepTitle}` }).click();
    await page.getByRole("menuitem", { name: "Pin to today" }).click();
    await expect(page.getByText("Pinned to Today")).toBeVisible();

    // Both on Today's pinned list; the step says which task it belongs to.
    await openToday(page);
    const list = pinned(page);
    await expect(list.getByRole("checkbox", { name: taskTitle })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: stepTitle })).toBeVisible();
    await expect(list.getByText(`Step of ${parentTitle}`)).toBeVisible();
  });

  test("checking a pinned step checks it in its task and updates progress", async ({ page }) => {
    const parent = await createTask(page, uniq("Progress parent"));
    const stepTitle = uniq("Pinned step");
    const stepId = await addStep(page, parent.id, stepTitle, 1); // 1 of 4 weight → 25%
    await addStep(page, parent.id, uniq("Other step"), 3);
    await api(page).post("/api/pins", { date: todayISO(), step_id: stepId });
    expect((await getTask(page, parent.id)).progress).toBe(0);

    await openToday(page);
    const check = pinned(page).getByRole("checkbox", { name: stepTitle });
    await expect(check).toHaveAttribute("aria-checked", "false");
    await check.click();
    await expect(check).toHaveAttribute("aria-checked", "true");

    await expect
      .poll(async () => (await getTask(page, parent.id)).steps.find((s) => s.id === stepId)?.done)
      .toBe(true);
    const task = await getTask(page, parent.id);
    expect(task.progress).toBe(25);
  });

  test("move unfinished to tomorrow, Undo brings them back; a routine stays put", async ({ page }) => {
    const today = todayISO();
    const tomorrow = todayISO(1);
    // Never move pins this test didn't make: run only on a day with none.
    const before = await agendaOf(page, today);
    test.skip(before.pins.some((p) => !p.done), "today already has unfinished pins the test didn't create");

    const taskTitle = uniq("Carry task");
    const parentTitle = uniq("Carry parent");
    const stepTitle = uniq("Carry step");
    const recurringTitle = uniq("Carry routine");
    const task = await createTask(page, taskTitle);
    const parent = await createTask(page, parentTitle);
    const stepId = await addStep(page, parent.id, stepTitle);
    const recurring = await createTask(page, recurringTitle, { priority: "medium" });
    await api(page).put(`/api/tasks/${recurring.id}/recurrence`, { frequency: "daily" });
    await api(page).post("/api/pins", { date: today, task_id: task.id });
    await api(page).post("/api/pins", { date: today, step_id: stepId });

    await openToday(page);
    const list = pinned(page);
    await expect(list.getByRole("checkbox", { name: taskTitle })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: stepTitle })).toBeVisible();
    await expect(routine(page).getByRole("checkbox", { name: recurringTitle })).toBeVisible();

    // Move → gone from today; the routine stays (it isn't a pin).
    // Counts are not exact: other specs share the sandbox and may pin too.
    await page.getByRole("button", { name: /^Move \d+ unfinished to tomorrow$/ }).click();
    const moved = /^Moved \d+ to tomorrow$/;
    await expect(page.getByText(moved)).toBeVisible();
    await expect(list.getByRole("checkbox", { name: taskTitle })).toBeHidden();
    await expect(list.getByRole("checkbox", { name: stepTitle })).toBeHidden();
    await expect(routine(page).getByRole("checkbox", { name: recurringTitle })).toBeVisible();

    // Tomorrow: both pins are there; the routine is tomorrow's own occurrence
    // (in Routine, not a moved pin).
    await dayChip(page, "Tomorrow").click();
    await expect(page.getByRole("heading", { name: "Tomorrow", level: 1 })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: taskTitle })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: stepTitle })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: recurringTitle })).toHaveCount(0);
    await expect(routine(page).getByRole("checkbox", { name: recurringTitle })).toBeVisible();
    const mine = (a: Agenda) => a.pins.map((p) => p.task_id).filter((id) => id === task.id || id === parent.id);
    expect(mine(await agendaOf(page, tomorrow)).sort()).toEqual([task.id, parent.id].sort());
    expect((await agendaOf(page, tomorrow)).pins.some((p) => p.task_id === recurring.id)).toBe(false);

    // Undo from the toast (still showing) → they leave tomorrow, back on today.
    await toastUndo(page, /Moved \d+ to tomorrow/).click();
    await expect(list.getByRole("checkbox", { name: taskTitle })).toBeHidden();
    await expect(list.getByRole("checkbox", { name: stepTitle })).toBeHidden();
    await dayChip(page, "Today").click();
    await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: taskTitle })).toBeVisible();
    await expect(list.getByRole("checkbox", { name: stepTitle })).toBeVisible();
    expect(mine(await agendaOf(page, today)).sort()).toEqual([task.id, parent.id].sort());
    expect(mine(await agendaOf(page, tomorrow))).toEqual([]);
    // The routine was never touched: today's occurrence is still open.
    expect((await agendaOf(page, today)).routine.find((r) => r.task_id === recurring.id)).toMatchObject({
      done: false,
    });
  });

  test("a daily recurring task shows with its repeat marker; checking it marks only today", async ({ page }) => {
    const title = uniq("Daily routine");
    const task = await createTask(page, title, { priority: "medium" });
    await api(page).put(`/api/tasks/${task.id}/recurrence`, { frequency: "daily" });

    await openToday(page);
    const row = routine(page).getByRole("listitem").filter({ hasText: title });
    await expect(row).toBeVisible();
    await expect(row.getByRole("img", { name: "Recurring" })).toBeVisible();

    const check = row.getByRole("checkbox", { name: title });
    await check.click();
    await expect(check).toHaveAttribute("aria-checked", "true");

    await expect
      .poll(async () => (await agendaOf(page, todayISO())).routine.find((r) => r.task_id === task.id)?.done)
      .toBe(true);
    const tomorrow = await agendaOf(page, todayISO(1));
    expect(tomorrow.routine.find((r) => r.task_id === task.id)).toMatchObject({ done: false });

    // And on screen: tomorrow's occurrence is still open.
    await dayChip(page, "Tomorrow").click();
    await expect(page.getByRole("heading", { name: "Tomorrow", level: 1 })).toBeVisible();
    await expect(routine(page).getByRole("checkbox", { name: title })).toHaveAttribute("aria-checked", "false");
  });

  test("Android back closes the Plan sheet and the task panel, staying on Today", async ({ page }) => {
    const title = uniq("Back task");
    const task = await createTask(page, title);
    await api(page).post("/api/pins", { date: todayISO(), task_id: task.id });

    await openToday(page);
    // The Plan sheet closes through the browser's CloseWatcher, which the
    // Android back gesture and Escape trigger; history.back() (page.goBack)
    // does not, so Escape stands in for the gesture here.
    await pinned(page).getByRole("button", { name: /Plan$/ }).click();
    const sheet = page.getByRole("dialog", { name: "Plan today" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole("heading", { name: "Today", level: 1 })).toBeVisible();

    // The task panel (a bottom sheet in the URL, ?task=): real history Back.
    await pinned(page).getByRole("button", { name: new RegExp(`^${title}`) }).click();
    await expect(page).toHaveURL(new RegExp(`task=${task.id}`));
    const panel = page.getByRole("dialog");
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toBeHidden();
    await expect(page).toHaveURL(/\/today$/);
    await expect(pinned(page).getByRole("checkbox", { name: title })).toBeVisible();
  });

  test("drag a pin to the top with touch", async ({ page }) => {
    const first = uniq("Drag first");
    const second = uniq("Drag second");
    const a = await createTask(page, first);
    const b = await createTask(page, second);
    const today = todayISO();
    test.skip(
      (await agendaOf(page, today)).pins.length > 0,
      "today already has pins the test didn't create (order would be ambiguous)",
    );
    await api(page).post("/api/pins", { date: today, task_id: a.id });
    await api(page).post("/api/pins", { date: today, task_id: b.id });

    await openToday(page);
    const from = pinned(page).getByRole("button", { name: `Reorder ${second}` });
    const to = pinned(page).getByRole("button", { name: `Reorder ${first}` });
    await touchDrag(page, from, to);

    await expect
      .poll(async () =>
        (await agendaOf(page, today)).pins.map((p) => p.task_id).filter((id) => id === a.id || id === b.id),
      )
      .toEqual([b.id, a.id]);
    await expect(pinned(page).getByRole("checkbox").first()).toHaveAccessibleName(second);
  });
});

/**
 * A real touch drag through the DevTools protocol (Playwright has no touch
 * move): press on the handle, nudge it, wait until dnd-kit picks the item up
 * (the handle gets aria-pressed), slide, release.
 */
async function touchDrag(page: Page, handle: Locator, target: Locator) {
  const cdp = await page.context().newCDPSession(page);
  const a = (await handle.boundingBox())!;
  const b = (await target.boundingBox())!;
  const x = a.x + a.width / 2;
  const y0 = a.y + a.height / 2;
  const y1 = b.y + b.height / 2 - 8; // just above the target's centre
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y === undefined ? [] : [{ x, y }],
    });
  await touch("touchStart", y0);
  // 7 px: past the pointer sensor's 6 px start distance, inside the touch
  // sensor's 8 px tolerance, so whichever sensor owns the press picks it up.
  await touch("touchMove", y0 - 7);
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  const steps = 8;
  for (let i = 1; i <= steps; i++) await touch("touchMove", y0 + ((y1 - y0) * i) / steps);
  await touch("touchEnd");
  await cdp.detach();
}

import { expect, test, type Page } from "@playwright/test";

import { api, todayISO, uniq } from "./helpers";

/**
 * Spaces, departments, tasks and steps on a phone (docs/SPEC.md "Space",
 * "Department", "Task", "Step", "Progress and status rules").
 * Everything created here is an "E2E ..." space (its tasks, steps and
 * departments go with it) or an "E2E ..." event, removed after each test.
 */

type Created = { spaces: string[]; events: string[] };
let created: Created;

test.beforeEach(() => {
  created = { spaces: [], events: [] };
});

test.afterEach(async ({ page }) => {
  // page.request keeps working even if the test failed mid-way.
  if (page.url() === "about:blank") await page.goto("/spaces");
  const a = api(page);
  for (const id of created.events) await a.del(`/api/events/${id}`);
  for (const id of created.spaces) await a.del(`/api/spaces/${id}`);
});

async function newSpace(page: Page, label = "Space") {
  const space = await api(page).post("/api/spaces", {
    name: uniq(label),
    color: "teal",
    icon: "🧪",
  });
  created.spaces.push(space.id);
  return space as { id: string; name: string };
}

/** The task panel (bottom sheet on phone), named "Task: <title>". */
const panel = (page: Page) => page.getByRole("dialog", { name: /^Task: / });

async function expectProgress(page: Page, title: string, pct: number) {
  const p = panel(page);
  await expect(
    p.getByRole("progressbar", { name: `${title} progress` }),
  ).toHaveAttribute("aria-valuenow", String(pct));
  await expect(p.getByText(`${pct}%`, { exact: true })).toBeVisible();
}

test.describe("tasks and spaces", () => {
  test("create a space, a department, a task and weighted steps; the last check auto-completes it", async ({
    page,
  }) => {
    const spaceName = uniq("Space");
    const deptName = uniq("Dept");
    const taskTitle = uniq("Task");

    // 1. Create the space from the Spaces tab.
    await page.goto("/spaces");
    await page.getByRole("button", { name: "New space" }).click();
    await page.getByLabel("Name", { exact: true }).fill(spaceName);
    await page.getByRole("button", { name: "Create space" }).click();
    await page.waitForURL(/\/spaces\/[0-9a-f-]{36}/);
    created.spaces.push(page.url().match(/\/spaces\/([0-9a-f-]{36})/)![1]);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(spaceName);

    // 2. Add a department.
    await page.getByRole("button", { name: "Department", exact: true }).click();
    await page.getByLabel("New department name").fill(deptName);
    await page.getByRole("button", { name: "Add department" }).click();
    const column = page.getByRole("region", { name: deptName });
    await expect(column).toBeVisible();

    // 3. Add a task inside that department.
    await column.getByRole("button", { name: "Add task" }).click();
    await column.getByLabel("New task title").fill(taskTitle);
    const createdTask = page.waitForResponse(
      (r) => r.url().endsWith("/api/tasks") && r.request().method() === "POST",
    );
    await column.getByRole("button", { name: "Add task" }).click();
    const task = await (await createdTask).json();
    expect(task.department_id).not.toBeNull();
    await expect(column.getByText(taskTitle)).toBeVisible();

    // 4. Open the task panel.
    await column.getByText(taskTitle).click();
    await expect(panel(page)).toBeVisible();
    await expect(
      panel(page).getByRole("button", { name: "Status: To do. Change" }),
    ).toBeVisible();

    // 5. Three steps, weighted S, M, L (a new step is Small; the chip cycles S → M → L).
    const steps = [uniq("Step S"), uniq("Step M"), uniq("Step L")];
    const addStep = panel(page).getByLabel("Add a step");
    for (const title of steps) {
      const saved = page.waitForResponse(
        (r) => r.url().includes(`/api/tasks/${task.id}/steps`) && r.request().method() === "POST",
      );
      await addStep.fill(title);
      await addStep.press("Enter");
      await saved;
    }
    const row = (title: string) =>
      panel(page).getByRole("listitem").filter({ hasText: title });
    for (const title of steps) {
      await expect(row(title).getByRole("button", { name: "Weight: Small. Change" })).toBeVisible();
    }
    await row(steps[1]).getByRole("button", { name: /^Weight:/ }).click();
    await expect(row(steps[1]).getByRole("button", { name: "Weight: Medium. Change" })).toBeVisible();
    await row(steps[2]).getByRole("button", { name: /^Weight:/ }).click();
    await expect(row(steps[2]).getByRole("button", { name: "Weight: Medium. Change" })).toBeVisible();
    await row(steps[2]).getByRole("button", { name: /^Weight:/ }).click();
    await expect(row(steps[2]).getByRole("button", { name: "Weight: Large. Change" })).toBeVisible();
    await expect.poll(async () => (await api(page).get(`/api/tasks/${task.id}`)).steps.map((s: { weight: number }) => s.weight)).toEqual([1, 2, 3]);
    await expectProgress(page, taskTitle, 0);

    // 6. Check them one by one: 1/6 → 17%, 3/6 → 50%, 6/6 → 100% and done.
    const check = async (title: string) => {
      const saved = page.waitForResponse(
        (r) => r.url().includes("/api/steps/") && r.request().method() === "PATCH",
      );
      await row(title).getByRole("checkbox", { name: `Check ${title}` }).click();
      await saved;
      await expect(row(title).getByRole("checkbox", { name: `Uncheck ${title}` })).toBeChecked();
    };
    await check(steps[0]);
    await expectProgress(page, taskTitle, 17);
    await expect(panel(page).getByRole("button", { name: "Status: In progress. Change" })).toBeVisible();

    await check(steps[1]);
    await expectProgress(page, taskTitle, 50);

    await check(steps[2]);
    await expectProgress(page, taskTitle, 100);
    await expect(panel(page).getByRole("button", { name: "Status: Done. Change" })).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Reopen" })).toBeVisible();
    await expect(page.getByText("Task done")).toBeVisible();

    const saved = await api(page).get(`/api/tasks/${task.id}`);
    expect(saved.status).toBe("done");
    expect(saved.progress).toBe(100);
    expect(saved.completed_at).not.toBeNull();
    expect(saved.steps.every((s: { done: boolean }) => s.done)).toBe(true);
  });

  test("reopening a manually-done task: in progress, progress back to its steps, stays open", async ({
    page,
  }) => {
    await page.goto("/spaces");
    const a = api(page);
    const space = await newSpace(page);
    const title = uniq("Task");
    const task = await a.post("/api/tasks", { space_id: space.id, title });
    const ids: string[] = [];
    for (const weight of [1, 2, 3]) {
      const res = await a.post(`/api/tasks/${task.id}/steps`, { title: uniq(`Step ${weight}`), weight });
      ids.push(res.step.id);
    }
    // S + M checked = 3/6 = 50%, then marked done by hand with L unchecked.
    await a.patch(`/api/steps/${ids[0]}`, { done: true });
    await a.patch(`/api/steps/${ids[1]}`, { done: true });
    const done = await a.post(`/api/tasks/${task.id}/complete`, {});
    expect(done.status).toBe("done");

    await page.goto(`/spaces/${space.id}?task=${task.id}`);
    await expect(panel(page).getByRole("button", { name: "Status: Done. Change" })).toBeVisible();
    await expectProgress(page, title, 100);

    await panel(page).getByRole("button", { name: "Reopen" }).click();
    await expect(page.getByText("Reopened")).toBeVisible();
    await expect(panel(page).getByRole("button", { name: "Status: In progress. Change" })).toBeVisible();
    await expectProgress(page, title, 50);
    await expect(panel(page).getByRole("button", { name: "Done", exact: true })).toBeVisible();

    // Stays open after a reload.
    await page.reload();
    await expect(panel(page).getByRole("button", { name: "Status: In progress. Change" })).toBeVisible();
    await expectProgress(page, title, 50);
    const saved = await a.get(`/api/tasks/${task.id}`);
    expect(saved.status).toBe("in_progress");
    expect(saved.completed_at).toBeNull();
    expect(saved.progress).toBe(50);
  });

  test("reopening an auto-done task (all steps checked): in progress at 100%, not auto-done again", async ({
    page,
  }) => {
    await page.goto("/spaces");
    const a = api(page);
    const space = await newSpace(page);
    const title = uniq("Task");
    const task = await a.post("/api/tasks", { space_id: space.id, title });
    const ids: string[] = [];
    for (const weight of [1, 2, 3]) {
      const res = await a.post(`/api/tasks/${task.id}/steps`, { title: uniq(`Step ${weight}`), weight });
      ids.push(res.step.id);
    }
    for (const id of ids) await a.patch(`/api/steps/${id}`, { done: true });
    expect((await a.get(`/api/tasks/${task.id}`)).status).toBe("done");

    await page.goto(`/spaces/${space.id}?task=${task.id}`);
    await expect(panel(page).getByRole("button", { name: "Status: Done. Change" })).toBeVisible();
    await panel(page).getByRole("button", { name: "Reopen" }).click();
    await expect(panel(page).getByRole("button", { name: "Status: In progress. Change" })).toBeVisible();
    await expectProgress(page, title, 100);

    await page.reload();
    await expect(panel(page).getByRole("button", { name: "Status: In progress. Change" })).toBeVisible();
    const saved = await a.get(`/api/tasks/${task.id}`);
    expect(saved.status).toBe("in_progress");
    expect(saved.completed_at).toBeNull();
  });

  test("a waiting task with a passed nudge date shows as late on Home", async ({ page }) => {
    await page.goto("/spaces");
    const space = await newSpace(page);
    const title = uniq("Waiting");
    await api(page).post("/api/tasks", {
      space_id: space.id,
      title,
      status: "waiting",
      waiting_on_text: "E2E Org",
      nudge_on: todayISO(-3),
    });

    await page.goto("/");
    const lateNudges = page.getByRole("button", { name: /Late nudges/ });
    await expect(lateNudges).toBeVisible();
    const count = Number((await lateNudges.innerText()).match(/\d+/)![0]);
    expect(count).toBeGreaterThanOrEqual(1);

    const waiting = page.getByRole("region", { name: /^Waiting/ });
    const card = waiting.getByRole("button", { name: new RegExp(title) });
    await expect(card).toBeVisible();
    await expect(card).toContainText("E2E Org");
    const nudge = card.getByText(/^Nudge was due /);
    await expect(nudge).toBeVisible();
    // Red = the danger colour (spec: red only for overdue / late nudges).
    await expect(nudge).toHaveClass(/text-danger/);
  });

  test("deleting a space shows what goes, removes it, and keeps its linked event", async ({
    page,
  }) => {
    await page.goto("/spaces");
    const a = api(page);
    const space = await newSpace(page);
    const dept = await a.post(`/api/spaces/${space.id}/departments`, { name: uniq("Dept") });
    const t1 = await a.post("/api/tasks", { space_id: space.id, department_id: dept.id, title: uniq("Task") });
    await a.post("/api/tasks", { space_id: space.id, title: uniq("Task") });
    await a.post(`/api/tasks/${t1.id}/steps`, { title: uniq("Step"), weight: 2 });
    const event = await a.post("/api/events", {
      title: uniq("Event"),
      date: todayISO(1),
      start_time: "14:00:00",
      space_id: space.id,
    });
    created.events.push(event.id);

    await page.goto(`/spaces/${space.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(space.name);
    await page.getByRole("button", { name: "Space options" }).click();
    await page.getByRole("menuitem", { name: "Delete forever" }).click();

    const dialog = page.getByRole("alertdialog", { name: `Delete “${space.name}” forever?` });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("2 tasks and their 1 step deleted")).toBeVisible();
    await expect(dialog.getByText("1 department deleted")).toBeVisible();
    await expect(dialog.getByText("1 event kept, unlinked")).toBeVisible();

    await dialog.getByRole("button", { name: "Delete forever" }).click();
    await page.waitForURL(/\/spaces$/);
    await expect(page.getByText(`“${space.name}” deleted`)).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(space.name) })).toHaveCount(0);

    const gone = await page.request.get(`/api/spaces/${space.id}`);
    expect(gone.status()).toBe(404);
    const tasks = await page.request.get(`/api/tasks/${t1.id}`);
    expect(tasks.status()).toBe(404);
    const kept = await a.get(`/api/events/${event.id}`);
    expect(kept.title).toBe(event.title);
    expect(kept.space_id).toBeNull();
  });
});

test("a tick on the board marks the task done, and Undo brings it back", { tag: "@desktop" }, async ({ page }) => {
  const [space] = (await api(page).get("/api/spaces")) as { id: string }[];
  const task = await api(page).post("/api/tasks", { space_id: space.id, title: uniq("Tick") });
  const status = async () => (await api(page).get(`/api/tasks/${task.id}`)).status;
  try {
    await page.goto(`/spaces/${space.id}`);
    await page.getByRole("checkbox", { name: `Mark done: ${task.title}` }).click();
    const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Done" });
    await expect(toast).toBeVisible();
    await expect.poll(status).toBe("done");
    await toast.getByRole("button", { name: "Undo" }).click();
    await expect.poll(status).toBe("todo");
    await expect(page.getByRole("checkbox", { name: `Mark done: ${task.title}` })).toBeVisible();
  } finally {
    await api(page).del(`/api/tasks/${task.id}`);
  }
});

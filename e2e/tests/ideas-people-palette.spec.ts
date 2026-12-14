import { expect, test, type Page } from "@playwright/test";

import { api, todayISO, uniq } from "./helpers";

// SPEC §6 Ideas inbox, §8 People, §7 Quick add / command palette.
// Everything is created with uniq() ("E2E …") and removed in afterEach.

type Hit = { id: string; title: string };
type Search = Record<"tasks" | "people" | "ideas" | "events", Hit[]>;

/** The random part of a uniq() name: unique enough to search for. */
const tokenOf = (name: string) => name.split(" ").pop()!;

/** What this test created: explicit ids plus search tokens for UI-made items. */
function tracker() {
  const ids = { tasks: [] as string[], people: [] as string[], ideas: [] as string[] };
  const tokens: string[] = [];
  return {
    ids,
    tokens,
    /** Deletes everything tracked. Only items whose title holds an E2E token
     * are swept (search is fuzzy: never delete a near match). */
    async clean(page: Page) {
      const a = api(page);
      for (const token of tokens) {
        const res = (await a.get(`/api/search?q=${encodeURIComponent(token)}&limit=20`)) as Search;
        const mine = (h: Hit) => h.title.includes(token) && h.title.includes("E2E");
        ids.tasks.push(...res.tasks.filter(mine).map((h) => h.id));
        ids.people.push(...res.people.filter(mine).map((h) => h.id));
        ids.ideas.push(...res.ideas.filter(mine).map((h) => h.id));
      }
      for (const id of new Set(ids.ideas)) await a.del(`/api/ideas/${id}`);
      for (const id of new Set(ids.tasks)) await a.del(`/api/tasks/${id}`);
      for (const id of new Set(ids.people)) await a.del(`/api/people/${id}`);
    },
  };
}

async function spaceId(page: Page, name: string): Promise<string> {
  const spaces = (await api(page).get("/api/spaces")) as { id: string; name: string }[];
  const s = spaces.find((x) => x.name === name);
  expect(s, `seeded space ${name}`).toBeTruthy();
  return s!.id;
}

let made: ReturnType<typeof tracker>;
test.beforeEach(() => {
  made = tracker();
});
test.afterEach(async ({ page }) => {
  await made.clean(page);
});

// --- Ideas ---------------------------------------------------------------------------

test.describe("ideas", () => {
  test("capture an idea from the quick capture box", async ({ page }) => {
    const text = uniq("idea");
    made.tokens.push(tokenOf(text));
    await page.goto("/ideas");
    const box = page.getByLabel("New idea");
    await box.fill(text);
    await box.press("Enter");
    await expect(page.getByText("Idea saved")).toBeVisible();
    await expect(page.getByRole("button", { name: `Edit idea: ${text}` })).toBeVisible();
    await expect(box).toHaveValue("");
  });

  test("share target prefills the box, Save captures it", async ({ page }) => {
    const text = uniq("shared");
    made.tokens.push(tokenOf(text));
    // manifest share_target: GET /ideas?share_title&share_text&share_url
    await page.goto(`/ideas?share_text=${encodeURIComponent(text)}`);
    await expect(page.getByText("Shared from another app")).toBeVisible();
    await expect(page.getByLabel("New idea")).toHaveValue(text);
    // The URL is tidied so Back or a reload doesn't bring the text back.
    await expect(page).toHaveURL(/\/ideas$/);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: `Edit idea: ${text}` })).toBeVisible();
  });

  test("convert an idea to a task in a chosen space", async ({ page }) => {
    await page.goto("/ideas");
    const career = await spaceId(page, "Career");
    const text = uniq("convert");
    const idea = (await api(page).post("/api/ideas", { text })) as { id: string };
    made.ids.ideas.push(idea.id);
    made.tokens.push(tokenOf(text));
    await page.reload();

    await page.getByRole("button", { name: `More for “${text}”` }).click();
    await page.getByRole("menuitem", { name: /Make it a task/ }).click();
    const sheet = page.getByRole("dialog", { name: "Make it a task" });
    await sheet.getByRole("radiogroup", { name: "Space" }).getByRole("radio", { name: /^Career/ }).click();
    await sheet.getByRole("button", { name: "Create task" }).click();
    await expect(page.getByText("Task created")).toBeVisible();
    // Gone from the open ideas.
    await expect(page.getByRole("button", { name: `Edit idea: ${text}` })).toHaveCount(0);

    const converted = (await api(page).get("/api/ideas?status=converted")) as {
      id: string;
      converted_task_id: string | null;
    }[];
    const mine = converted.find((i) => i.id === idea.id);
    expect(mine?.converted_task_id).toBeTruthy();
    made.ids.tasks.push(mine!.converted_task_id!);
    const task = (await api(page).get(`/api/tasks/${mine!.converted_task_id}`)) as {
      title: string;
      space_id: string;
    };
    expect(task.space_id).toBe(career);
    expect(task.title).toBe(text);
  });
});

// --- People --------------------------------------------------------------------------

test.describe("people", () => {
  test("add a person with family, a hobby and a contact-log entry", async ({ page }) => {
    const name = uniq("Person");
    const cousin = uniq("Cousin");
    const hobby = uniq("chess");
    const summary = uniq("call about the club");
    made.tokens.push(tokenOf(name));

    await page.goto("/people");
    await page.getByRole("button", { name: "Person", exact: true }).click();
    const form = page.getByRole("dialog", { name: "New person" });
    await form.getByLabel("Full name").fill(name);
    await form.getByLabel("Phone").fill("+1 202 555 0142");
    await form.getByLabel("Email").fill("e2e.person@example.com");
    await form.getByRole("button", { name: "Add person" }).click();
    await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
    const personId = page.url().split("/").pop()!;
    made.ids.people.push(personId);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    await expect(page.getByText("e2e.person@example.com")).toBeVisible();

    // Family and friends: one entry, through the edit sheet.
    await page.getByRole("button", { name: "Edit family and friends" }).click();
    const fam = page.getByRole("dialog", { name: "Family and friends" });
    await fam.getByRole("button", { name: "Add someone" }).click();
    await fam.getByLabel("Name", { exact: true }).fill(cousin);
    await fam.getByLabel("Relation").selectOption("cousin");
    await fam.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Family and friends saved")).toBeVisible();
    const family = page.getByRole("region", { name: "Family and friends" });
    await expect(family.getByText(cousin)).toBeVisible();
    await expect(family.getByText(/Cousin$/)).toBeVisible();

    // A hobby tag (Enter adds it).
    const saved = page.waitForResponse(
      (r) => r.url().includes(`/api/people/${personId}/tags`) && r.request().method() === "PUT",
    );
    const addHobby = page.getByLabel("Add to hobbies");
    await addHobby.fill(hobby);
    await addHobby.press("Enter");
    expect((await saved).ok()).toBeTruthy();
    await expect(page.getByRole("region", { name: "Likes and hobbies" }).getByText(hobby)).toBeVisible();

    // A contact-log entry.
    const log = page.getByRole("region", { name: "Contact log" });
    await log.getByLabel("Summary").fill(summary);
    await log.getByRole("radio", { name: "Call" }).click();
    await log.getByRole("button", { name: "Log it" }).click();
    await expect(log.getByText(summary)).toBeVisible();

    // The server really has all three.
    const person = (await api(page).get(`/api/people/${personId}`)) as {
      family: { name: string; relation: string }[];
      tags: { kind: string; value: string }[];
      contacts: { kind: string; value: string }[];
    };
    expect(person.family).toEqual([expect.objectContaining({ name: cousin, relation: "cousin" })]);
    expect(person.tags).toContainEqual({ kind: "hobby", value: hobby });
    expect(person.contacts.map((c) => c.value)).toEqual(
      expect.arrayContaining(["+1 202 555 0142", "e2e.person@example.com"]),
    );
  });

  test("a birthday in 3 days shows in Home's upcoming birthdays", async ({ page }) => {
    await page.goto("/");
    const name = uniq("Birthday");
    const [, month, day] = todayISO(3).split("-").map(Number);
    const person = (await api(page).post("/api/people", {
      full_name: name,
      birthday: { day, month, year: 1999 },
      contacts: [{ kind: "email", value: "e2e.bday@example.com", is_main: true }],
    })) as { id: string };
    made.ids.people.push(person.id);

    await page.reload();
    const birthdays = page.getByRole("region", { name: /^Birthdays/ });
    const row = birthdays.getByRole("link", { name: new RegExp(name) });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/Turns \d+/);
  });

  test("deleting a person keeps their task, waiting on their name as text", async ({ page }) => {
    await page.goto("/people");
    const career = await spaceId(page, "Career");
    const name = uniq("Waited");
    const person = (await api(page).post("/api/people", { full_name: name })) as { id: string };
    made.ids.people.push(person.id);
    const task = (await api(page).post("/api/tasks", {
      space_id: career,
      title: uniq("waiting task"),
      status: "waiting",
      waiting_on_person_id: person.id,
      nudge_on: todayISO(2),
    })) as { id: string };
    made.ids.tasks.push(task.id);

    await page.goto(`/people/${person.id}`);
    await page.getByRole("button", { name: `More for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Delete person" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Delete ${name}?` });
    await confirm.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText(`${name} deleted`)).toBeVisible();
    await expect(page).toHaveURL(/\/people$/);

    const after = (await api(page).get(`/api/tasks/${task.id}`)) as {
      status: string;
      waiting_on_person_id: string | null;
      waiting_on_text: string | null;
    };
    expect(after.status).toBe("waiting");
    expect(after.waiting_on_person_id).toBeNull();
    expect(after.waiting_on_text).toBe(name);
  });
});

// --- Command palette -----------------------------------------------------------------

test.describe("command palette", { tag: "@desktop" }, () => {
  const isPhone = () => test.info().project.name === "phone";

  /** Desktop: Ctrl+K. Phone: the search button in the page header. */
  async function openPalette(page: Page) {
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    if (isPhone()) await page.getByRole("button", { name: "Search or add" }).first().click();
    else await page.keyboard.press("Control+k");
    const input = page.getByPlaceholder("Search or add…");
    await expect(input).toBeVisible();
    return input;
  }

  test("opens and finds a task by part of its title", async ({ page }) => {
    await page.goto("/");
    const title = uniq("palette task");
    const task = (await api(page).post("/api/tasks", {
      space_id: await spaceId(page, "Career"),
      title,
    })) as { id: string };
    made.ids.tasks.push(task.id);

    const input = await openPalette(page);
    await input.fill(tokenOf(title));
    const hit = page.getByRole("option", { name: new RegExp(title) });
    await expect(hit).toBeVisible();
    await hit.click();
    await expect(page).toHaveURL(new RegExp(`task=${task.id}`));
  });

  test("quick-add prefixes create an idea and a task", async ({ page }) => {
    await page.goto("/");
    const career = await spaceId(page, "Career");
    const idea = uniq("palette idea");
    const taskTitle = uniq("palette add");
    made.tokens.push(tokenOf(idea), tokenOf(taskTitle));

    let input = await openPalette(page);
    await input.fill(`i ${idea}`);
    await expect(page.getByRole("option", { name: new RegExp(`Idea: ${idea}`) })).toBeVisible();
    await input.press("Enter");
    await expect(page.getByText("Idea saved")).toBeVisible();

    input = await openPalette(page);
    await input.fill(`t ${taskTitle} #career`);
    await expect(page.getByRole("option", { name: new RegExp(`Task: ${taskTitle}`) })).toContainText("Career");
    await input.press("Enter");
    await expect(page.getByText("Task added")).toBeVisible();

    const ideas = (await api(page).get(
      `/api/search?q=${encodeURIComponent(tokenOf(idea))}`,
    )) as Search;
    expect(ideas.ideas.map((h) => h.title)).toContain(idea);
    const tasks = (await api(page).get(`/api/tasks?space_id=${career}`)) as {
      title: string;
    }[];
    expect(tasks.map((t) => t.title)).toContain(taskTitle);
  });

  test('"?" opens the cheat sheet and "T" goes to Today', async ({ page }) => {
    test.skip(isPhone(), "keyboard shortcuts are desktop only");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.keyboard.press("Shift+Slash"); // "?"
    const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText("Go to Today")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await page.keyboard.press("t");
    await expect(page).toHaveURL(/\/today/);
  });
});

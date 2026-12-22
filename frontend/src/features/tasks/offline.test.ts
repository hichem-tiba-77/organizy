import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (k: string) => disk.get(k),
  set: async (k: string, v: unknown) => void disk.set(k, v),
  del: async (k: string) => void disk.delete(k),
  update: async (k: string, f: (v: unknown) => unknown) =>
    void disk.set(k, f(disk.get(k))),
}));

import { useCreatePin, useMovePin, useSetPinDone } from "@/features/today/api";
import type { Agenda, Dashboard, Task, TaskDetail } from "@/lib/api";
import type { Change } from "@/lib/outbox";
import { makeQueryClient, qk } from "@/lib/query";

import {
  useAddStep,
  useCompleteTask,
  useCreateTask,
  useMoveTask,
  useReopenTask,
  useSetRecurrence,
  useSetStepDone,
} from "./api";

const TODAY = "2026-12-10";
let qc: QueryClient;
const renderIt = <T>(hook: () => T) =>
  renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children),
  }).result;
const queue = () => (disk.get("organizy:outbox") as Change[]) ?? [];
const agenda = (date = TODAY) => qc.getQueryData<Agenda>(qk.agenda(date))!;
const home = () => qc.getQueryData<Dashboard>(qk.dashboard())!;
const task = (id: string) => qc.getQueryData<TaskDetail>(qk.task(id))!;

beforeEach(() => {
  disk.clear();
  onlineManager.setOnline(false);
  qc = makeQueryClient();
  const day = (date: string) => ({ date, pins: [], suggestions: [] });
  qc.setQueryData(qk.agenda(TODAY), day(TODAY));
  qc.setQueryData(qk.agenda("2026-12-11"), day("2026-12-11"));
  qc.setQueryData(qk.tasks({ space_id: "s1" }), []);
  qc.setQueryData(qk.dashboard(), {
    today: TODAY,
    focus: { overdue: 0, today: 0, late_nudges: 0 },
    overdue: [],
    due_today: [],
    this_week: [],
    waiting: [],
    active: [],
    important: [],
  });
});
afterEach(() => onlineManager.setOnline(true));

async function newTask() {
  const create = renderIt(() => useCreateTask());
  let made!: Task;
  await act(async () => {
    made = await create.current.mutateAsync({
      title: "Print the flyers",
      space_id: "s1",
      due_date: TODAY,
    });
  });
  return made;
}

describe("offline, a change shows everywhere at once", () => {
  it("a new task: its panel, its board and Home; the queue holds the same id", async () => {
    const made = await newTask();
    expect(task(made.id).title).toBe("Print the flyers");
    const board = qc.getQueryData<Task[]>(qk.tasks({ space_id: "s1" }))!;
    expect(board.map((t) => t.id)).toEqual([made.id]);
    expect(home().due_today.map((d) => d.task_id)).toEqual([made.id]);
    expect(home().focus.today).toBe(1);
    expect(JSON.parse(queue()[0].body!).id).toBe(made.id);
  });

  it("a step added then checked: the queue names the step it just made", async () => {
    const { id } = await newTask();
    const add = renderIt(() => useAddStep(id));
    await act(async () => void (await add.current.mutateAsync({ title: "A" })));
    const step = task(id).steps[0];
    expect(step.id).not.toMatch(/^tmp-/);
    const check = renderIt(() => useSetStepDone());
    await act(async () => {
      await check.current.mutateAsync({
        stepId: step.id,
        done: true,
        taskId: id,
      });
    });
    expect(task(id)).toMatchObject({ steps_done: 1, progress: 0 }); // never guessed
    expect(queue().map((c) => c.path)).toEqual([
      "/api/tasks",
      `/api/tasks/${id}/steps`,
      `/api/steps/${step.id}`,
    ]);
  });

  it("done, then Undo: Home and Today follow", async () => {
    const { id } = await newTask();
    const pin = renderIt(() => useCreatePin());
    await act(async () => {
      await pin.current.mutateAsync({ date: TODAY, task_id: id });
    });
    const done = renderIt(() => useCompleteTask());
    await act(async () => void (await done.current.mutateAsync(id)));
    expect(home().due_today).toEqual([]);
    expect(agenda().pins[0].done).toBe(true);
    const undo = renderIt(() => useReopenTask());
    await act(async () => void (await undo.current.mutateAsync(id)));
    expect(task(id).status).toBe("todo");
    expect(agenda().pins[0].done).toBe(false);
  });

  it("checking a pin completes its task", async () => {
    const { id } = await newTask();
    const pin = renderIt(() => useCreatePin());
    await act(async () => {
      await pin.current.mutateAsync({ date: TODAY, task_id: id });
    });
    expect(agenda().pins[0].title).toBe("Print the flyers");
    const check = renderIt(() => useSetPinDone(TODAY));
    await act(async () => {
      await check.current.mutateAsync({
        pinId: agenda().pins[0].id,
        done: true,
      });
    });
    expect(task(id).status).toBe("done");
  });

  it("pinning twice is refused like online; moving the pin takes it to the other day", async () => {
    const { id } = await newTask();
    const pin = renderIt(() => useCreatePin());
    await act(async () => {
      await pin.current.mutateAsync({ date: TODAY, task_id: id });
    });
    const waiting = queue().length;
    await act(async () => {
      await expect(
        pin.current.mutateAsync({ date: TODAY, task_id: id }),
      ).rejects.toMatchObject({ status: 409 });
    });
    expect(agenda().pins).toHaveLength(1);
    expect(queue()).toHaveLength(waiting);
    const move = renderIt(() => useMovePin());
    const pinId = agenda().pins[0].id;
    await act(async () => {
      await move.current.mutateAsync({ pinId, from: TODAY, to: "2026-12-11" });
    });
    expect(agenda().pins).toEqual([]);
    expect(agenda("2026-12-11").pins.map((p) => p.id)).toEqual([pinId]);
  });

  it("a task moved to another space changes boards", async () => {
    qc.setQueryData(qk.tasks({ space_id: "s2" }), []);
    const { id } = await newTask();
    const move = renderIt(() => useMoveTask());
    await act(async () => {
      await move.current.mutateAsync({
        taskId: id,
        to: { spaceId: "s2", departmentId: null },
      });
    });
    const board = (space_id: string) =>
      qc.getQueryData<Task[]>(qk.tasks({ space_id }))!.map((t) => t.id);
    expect(board("s1")).toEqual([]);
    expect(board("s2")).toEqual([id]);
  });

  it("checking the last step then Undo leaves the task as it was", async () => {
    const { id } = await newTask();
    const add = renderIt(() => useAddStep(id));
    await act(async () => void (await add.current.mutateAsync({ title: "A" })));
    const step = task(id).steps[0].id;
    const before = queue().length;
    const check = renderIt(() => useSetStepDone());
    for (const done of [true, false])
      await act(async () => {
        await check.current.mutateAsync({ stepId: step, done, taskId: id });
      });
    expect(queue()).toHaveLength(before);
    expect(task(id)).toMatchObject({ status: "todo", steps_done: 0 });
  });
});

describe("a task made repeating offline", () => {
  it("leaves Home, where a tick would complete the whole routine", async () => {
    const create = renderIt(() => useCreateTask());
    let id = "";
    await act(async () => {
      const t = await create.current.mutateAsync({
        space_id: "s1",
        title: "Water the plants",
        due_date: TODAY,
      });
      id = t.id;
    });
    expect(home().due_today).toHaveLength(1);
    const repeat = renderIt(() => useSetRecurrence(id));
    await act(async () => {
      await repeat.current.mutateAsync({ frequency: "daily" });
    });
    expect(home().due_today).toEqual([]);
    expect(home().focus.today).toBe(0);
    expect(task(id)).toMatchObject({ is_recurring: true, due_date: null });
    expect(queue().map((c) => c.method)).toEqual(["POST", "PUT"]);
  });
});

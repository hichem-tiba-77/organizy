import { describe, expect, it } from "vitest";

import type { Dashboard, DueItem } from "@/lib/api";

import { canQuickDone, withoutItem } from "./use-quick-done";

const item = (over: Partial<DueItem>): DueItem => ({
  kind: "task",
  task_id: "t1",
  step_id: null,
  title: "Task",
  task_title: null,
  due_date: "2026-12-09",
  space_id: "s1",
  priority: "medium",
  status: "todo",
  progress: 0,
  ...over,
});

const dash = (over: Partial<Dashboard>): Dashboard =>
  ({
    today: "2026-12-10",
    week_end: "2026-12-12",
    focus: { overdue: 2, today: 1, waiting_late: 3 },
    overdue: [],
    due_today: [],
    this_week: [],
    waiting: [],
    active: [],
    birthdays: [],
    spaces: [],
    today_preview: { events: [], pins: [], routine: [] },
    ...over,
  }) as Dashboard;

describe("withoutItem (optimistic Home update)", () => {
  it("removes only the matching task and recounts the focus strip", () => {
    const a = item({ task_id: "a" });
    const b = item({ task_id: "b" });
    const step = item({ kind: "step", task_id: "c", step_id: "s" });
    const out = withoutItem(dash({ overdue: [a, b], due_today: [step] }), a);
    expect(out.overdue).toEqual([b]);
    expect(out.due_today).toEqual([step]);
    expect(out.focus).toEqual({ overdue: 1, today: 1, waiting_late: 3 });
  });

  it("completing a task also drops its steps and its Active card", () => {
    const task = item({ task_id: "a" });
    const step = item({ kind: "step", task_id: "a", step_id: "s" });
    const other = item({ task_id: "b" });
    const out = withoutItem(
      dash({
        overdue: [task],
        this_week: [step, other],
        active: [{ id: "a" }, { id: "b" }] as never,
      }),
      task,
    );
    expect(out.this_week).toEqual([other]);
    expect(out.active.map((t) => t.id)).toEqual(["b"]);
  });

  it("does not offer quick-done on waiting tasks (it would clear their waiting data)", () => {
    expect(canQuickDone(item({ status: "waiting" }))).toBe(false);
    expect(
      canQuickDone(item({ kind: "step", step_id: "s", status: "waiting" })),
    ).toBe(true);
    expect(canQuickDone(item({ status: "todo" }))).toBe(true);
  });

  it("tells a step apart from its parent task", () => {
    const task = item({ task_id: "a" });
    const step = item({ kind: "step", task_id: "a", step_id: "s" });
    const out = withoutItem(dash({ this_week: [task, step] }), step);
    expect(out.this_week).toEqual([task]);
  });
});

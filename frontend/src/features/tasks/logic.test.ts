import { describe, expect, it } from "vitest";

import type { Step, StepMutation, Task, TaskDetail } from "@/lib/api";

import {
  movedLabel,
  draftFromRule,
  isAutoDone,
  mergeStepResult,
  nextWeight,
  patchDetail,
  reorderIds,
  revertFields,
  revertSteps,
  ruleFromDraft,
  waitingFields,
} from "./logic";

const step = (id: string, over: Partial<Step> = {}): Step => ({
  id,
  task_id: "t",
  title: id,
  weight: 1,
  done: false,
  done_at: null,
  due_date: null,
  position: 0,
  ...over,
});

const detail = (over: Partial<TaskDetail> = {}): TaskDetail =>
  ({
    id: "t",
    space_id: "s",
    department_id: null,
    title: "Task",
    status: "todo",
    progress: 0,
    steps_total: 2,
    steps_done: 0,
    person_ids: [],
    steps: [step("a"), step("b", { position: 1 })],
    ...over,
  }) as TaskDetail;

describe("nextWeight", () => {
  it("cycles S -> M -> L -> S", () => {
    expect(nextWeight(1)).toBe(2);
    expect(nextWeight(2)).toBe(3);
    expect(nextWeight(3)).toBe(1);
  });
});

describe("isAutoDone", () => {
  it("is true only on the transition to done", () => {
    expect(isAutoDone("in_progress", "done")).toBe(true);
    expect(isAutoDone("waiting", "done")).toBe(true);
    expect(isAutoDone("done", "done")).toBe(false);
    expect(isAutoDone("todo", "in_progress")).toBe(false);
  });
});

describe("patchDetail", () => {
  it("applies field changes", () => {
    expect(patchDetail(detail(), { fields: { title: "New" } }).title).toBe(
      "New",
    );
  });

  it("transforms steps and recounts them, but never touches progress", () => {
    const next = patchDetail(detail({ progress: 40 }), {
      steps: (steps) =>
        steps.map((s) => (s.id === "a" ? { ...s, done: true } : s)),
    });
    expect(next.steps[0].done).toBe(true);
    expect(next.steps_done).toBe(1);
    expect(next.steps_total).toBe(2);
    expect(next.progress).toBe(40);
  });
});

describe("mergeStepResult", () => {
  it("takes the server's step and the task's new progress and status", () => {
    const res = {
      step: step("a", { done: true }),
      task: { ...detail(), progress: 50, status: "in_progress" } as Task,
    } as StepMutation;
    const next = mergeStepResult(detail(), res);
    expect(next.progress).toBe(50);
    expect(next.status).toBe("in_progress");
    expect(next.steps.find((s) => s.id === "a")?.done).toBe(true);
    expect(next.steps).toHaveLength(2);
  });

  it("appends a step the detail doesn't have yet", () => {
    const res = {
      step: step("c", { position: 2 }),
      task: { ...detail(), steps_total: 3 } as Task,
    } as StepMutation;
    expect(mergeStepResult(detail(), res).steps.map((s) => s.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("reorderIds", () => {
  it("moves one id to where another was", () => {
    expect(reorderIds(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
    expect(reorderIds(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
  });

  it("returns the same order for an unknown id", () => {
    expect(reorderIds(["a", "b"], "x", "a")).toEqual(["a", "b"]);
  });
});

describe("waitingFields", () => {
  it("sets a person and clears the text", () => {
    expect(waitingFields({ kind: "person", personId: "p" })).toEqual({
      waiting_on_person_id: "p",
      waiting_on_text: null,
    });
  });

  it("sets trimmed free text and clears the person; blank clears both", () => {
    expect(waitingFields({ kind: "text", text: "  LabLabee " })).toEqual({
      waiting_on_person_id: null,
      waiting_on_text: "LabLabee",
    });
    expect(waitingFields({ kind: "text", text: "  " })).toEqual({
      waiting_on_person_id: null,
      waiting_on_text: null,
    });
  });
});

describe("recurrence drafts", () => {
  it("round-trips a weekly rule", () => {
    const draft = draftFromRule({
      frequency: "weekly",
      weekdays: [1, 3, 5],
      month_day: null,
      start_date: "2026-12-01",
      end_date: null,
    });
    expect(ruleFromDraft(draft)).toEqual({
      ok: true,
      rule: {
        frequency: "weekly",
        weekdays: [1, 3, 5],
        month_day: null,
        start_date: "2026-12-01",
        end_date: null,
      },
    });
  });

  it("a new weekly rule starts on the configured work week", () => {
    expect(draftFromRule(null, "sunday").weekdays).toEqual([7, 1, 2, 3, 4]);
    expect(draftFromRule(null, "monday").weekdays).toEqual([1, 2, 3, 4, 5]);
  });

  it("defaults a new rule to daily", () => {
    expect(ruleFromDraft(draftFromRule(null))).toEqual({
      ok: true,
      rule: {
        frequency: "daily",
        weekdays: [],
        month_day: null,
        start_date: null,
        end_date: null,
      },
    });
  });

  it("only sends the fields that belong to the frequency", () => {
    const draft = { ...draftFromRule(null), weekdays: [2], monthDay: 31 };
    expect(ruleFromDraft({ ...draft, frequency: "monthly" })).toMatchObject({
      ok: true,
      rule: { frequency: "monthly", weekdays: [], month_day: 31 },
    });
    expect(ruleFromDraft({ ...draft, frequency: "daily" })).toMatchObject({
      rule: { weekdays: [], month_day: null },
    });
  });

  it("rejects an empty week, a bad month day and an end before the start", () => {
    const base = draftFromRule(null);
    expect(
      ruleFromDraft({ ...base, frequency: "weekly", weekdays: [] }),
    ).toEqual({ ok: false, error: "Pick at least one day" });
    expect(
      ruleFromDraft({ ...base, frequency: "monthly", monthDay: 32 }),
    ).toEqual({ ok: false, error: "Day must be 1 to 31" });
    expect(
      ruleFromDraft({ ...base, start: "2026-12-10", end: "2026-12-01" }),
    ).toEqual({ ok: false, error: "End date is before the start" });
  });
});

describe("step helpers: edge cases", () => {
  it("treats an unknown weight as L, so the next tap is S", () => {
    expect(nextWeight(0)).toBe(1);
    expect(nextWeight(4)).toBe(1);
  });

  it("is not auto-done when a task is reopened or was already done", () => {
    expect(isAutoDone("todo", "done")).toBe(true);
    expect(isAutoDone("done", "in_progress")).toBe(false);
    expect(isAutoDone("done", "todo")).toBe(false);
  });

  it("leaves step counts alone when only fields change", () => {
    const next = patchDetail(detail({ steps_done: 1 }), {
      fields: { status: "done" },
    });
    expect(next.status).toBe("done");
    expect(next.steps_done).toBe(1);
    expect(next.steps_total).toBe(2);
  });

  it("recounts after a step is removed, without mutating the cached task", () => {
    const before = detail({
      steps: [step("a", { done: true }), step("b", { position: 1 })],
      steps_done: 1,
    });
    const next = patchDetail(before, {
      steps: (steps) => steps.filter((s) => s.id !== "a"),
    });
    expect(next.steps_total).toBe(1);
    expect(next.steps_done).toBe(0);
    expect(before.steps).toHaveLength(2);
    expect(before.steps_done).toBe(1);
  });

  it("replaces a known step in place, keeping the order", () => {
    const res = {
      step: step("b", { position: 1, title: "Renamed" }),
      task: { ...detail(), progress: 0 } as Task,
    } as StepMutation;
    const next = mergeStepResult(detail(), res);
    expect(next.steps.map((s) => [s.id, s.title])).toEqual([
      ["a", "a"],
      ["b", "Renamed"],
    ]);
  });

  it("moves to a neighbour's slot and never mutates the input", () => {
    const ids = ["a", "b", "c", "d"];
    expect(reorderIds(ids, "b", "c")).toEqual(["a", "c", "b", "d"]);
    expect(reorderIds(ids, "c", "b")).toEqual(["a", "c", "b", "d"]);
    expect(reorderIds(ids, "b", "b")).toBe(ids);
    expect(reorderIds(ids, "a", "x")).toBe(ids);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });
});

describe("recurrence drafts: edge cases", () => {
  it("loads a monthly rule and falls back to daily for an unknown frequency", () => {
    const monthly = draftFromRule({
      frequency: "monthly",
      weekdays: [],
      month_day: 31,
      start_date: null,
      end_date: "2027-02-28",
    });
    expect(monthly).toEqual({
      frequency: "monthly",
      weekdays: [7, 1, 2, 3, 4], // the work week, WEEK_START default Sunday
      monthDay: 31,
      start: null,
      end: "2027-02-28",
    });
    expect(
      draftFromRule({
        ...monthly,
        frequency: "yearly",
        month_day: null,
      } as never).frequency,
    ).toBe("daily");
  });

  it("copies the weekdays so editing the draft can't touch the cached rule", () => {
    const weekdays = [5, 1];
    const draft = draftFromRule({
      frequency: "weekly",
      weekdays,
      month_day: null,
      start_date: null,
      end_date: null,
    });
    draft.weekdays.push(3);
    expect(weekdays).toEqual([5, 1]);
  });

  it("sends weekdays sorted (ISO 1 = Monday ... 7 = Sunday)", () => {
    const draft = { ...draftFromRule(null), frequency: "weekly" as const };
    const res = ruleFromDraft({ ...draft, weekdays: [7, 1, 3] });
    expect(res).toMatchObject({ ok: true, rule: { weekdays: [1, 3, 7] } });
  });

  it("accepts month days 1 and 31 but not 0 or a fraction", () => {
    const base = { ...draftFromRule(null), frequency: "monthly" as const };
    expect(ruleFromDraft({ ...base, monthDay: 1 }).ok).toBe(true);
    expect(ruleFromDraft({ ...base, monthDay: 31 }).ok).toBe(true);
    expect(ruleFromDraft({ ...base, monthDay: 0 }).ok).toBe(false);
    expect(ruleFromDraft({ ...base, monthDay: 1.5 }).ok).toBe(false);
  });

  it("allows a one-day range and open-ended ranges, across the year end", () => {
    const base = draftFromRule(null);
    const ok = (start: string | null, end: string | null) =>
      ruleFromDraft({ ...base, start, end }).ok;
    expect(ok("2026-12-10", "2026-12-10")).toBe(true);
    expect(ok("2026-12-31", "2027-01-01")).toBe(true);
    expect(ok("2027-01-01", "2026-12-31")).toBe(false);
    expect(ok(null, "2026-12-01")).toBe(true);
    expect(ok("2026-12-01", null)).toBe(true);
  });
});

describe("revertFields (rollback of one failed write)", () => {
  it("puts back the fields this write set", () => {
    const set = { priority: "high" as const };
    const now = { ...detail(), ...set };
    expect(
      revertFields<TaskDetail>(now, { priority: "medium" }, set).priority,
    ).toBe("medium");
  });

  it("keeps a field a later write has changed since", () => {
    const now = { ...detail(), priority: "low" as const };
    const out = revertFields<TaskDetail>(
      now,
      { priority: "medium" },
      { priority: "high" },
    );
    expect(out.priority).toBe("low");
  });

  it("compares by identity, so arrays and objects work", () => {
    const ids = ["p1"];
    const now = { ...detail(), person_ids: ids };
    expect(
      revertFields<TaskDetail>(now, { person_ids: [] }, { person_ids: ids })
        .person_ids,
    ).toEqual([]);
    expect(
      revertFields<TaskDetail>(now, { person_ids: [] }, { person_ids: ["p1"] })
        .person_ids,
    ).toBe(ids);
  });
});

describe("revertSteps (rollback of one failed step write)", () => {
  const before = [step("a"), step("b", { position: 1 })];

  it("unchecks the step this write checked", () => {
    const after = before.map((s) => (s.id === "a" ? { ...s, done: true } : s));
    const out = revertSteps(after, before, after);
    expect(out.find((s) => s.id === "a")?.done).toBe(false);
  });

  it("keeps a step another write has saved since (server copy)", () => {
    const after = before.map((s) => (s.id === "a" ? { ...s, done: true } : s));
    const now = after.map((s) =>
      s.id === "a" ? step("a", { done: true, title: "renamed" }) : s,
    );
    expect(
      revertSteps(now, before, after).find((s) => s.id === "a")?.title,
    ).toBe("renamed");
  });

  it("removes the step this write added, and keeps one added since", () => {
    const after = [...before, step("tmp-1", { position: 2 })];
    const now = [...after, step("c", { position: 3 })];
    expect(revertSteps(now, before, after).map((s) => s.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("brings back the step this write deleted, where it was", () => {
    const after = [before[1]];
    expect(revertSteps(after, before, after).map((s) => s.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("undoes its reorder only if the order is still the one it set", () => {
    const after = [before[1], before[0]];
    expect(revertSteps(after, before, after).map((s) => s.id)).toEqual([
      "a",
      "b",
    ]);
    const c = step("c", { position: 2 });
    const moved = [before[1], c, before[0]];
    expect(revertSteps(moved, before, after).map((s) => s.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });
});

describe("movedLabel", () => {
  it("names the space, and the department when there is one", () => {
    expect(movedLabel({ space: "Horizon", department: "Events" }, false)).toBe(
      "Moved to Horizon · Events",
    );
    expect(movedLabel({ space: "Horizon", department: null }, false)).toBe(
      "Moved to Horizon",
    );
  });

  it("within the same space, names only the department", () => {
    expect(movedLabel({ space: "Horizon", department: "Events" }, true)).toBe(
      "Moved to Events",
    );
    expect(movedLabel({ space: "Horizon", department: null }, true)).toBe(
      "Moved to No department",
    );
  });
});

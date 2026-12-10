import { describe, expect, it } from "vitest";

import type { Step, StepMutation, Task, TaskDetail } from "@/lib/api";

import {
  draftFromRule,
  isAutoDone,
  mergeStepResult,
  nextWeight,
  patchDetail,
  reorderIds,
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

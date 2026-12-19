// Pure helpers for the task panel. No business rules here: progress, auto-done
// and recurrence dates come from the server. These only shape optimistic cache
// updates and form drafts.
import type {
  RecurrenceIn,
  Step,
  StepMutation,
  Task,
  TaskDetail,
  TaskStatus,
} from "@/lib/api";
import { workWeek } from "@/lib/recurrence";

/** S -> M -> L -> S (tap the weight chip to cycle). */
export function nextWeight(weight: number): 1 | 2 | 3 {
  return weight === 1 ? 2 : weight === 2 ? 3 : 1;
}

/** The server just completed the task (the step check that reached 100%). */
export function isAutoDone(before: TaskStatus, after: TaskStatus): boolean {
  return before !== "done" && after === "done";
}

export type OptimisticPatch = {
  fields?: Partial<Task>;
  steps?: (steps: Step[]) => Step[];
};

/**
 * An optimistic copy of a task detail. Step counts follow the steps (a count,
 * not a rule); progress is left alone: the bar always shows the server value.
 */
export function patchDetail(
  task: TaskDetail,
  { fields, steps }: OptimisticPatch,
): TaskDetail {
  const next = { ...task, ...fields };
  if (!steps) return next;
  const list = steps(task.steps);
  return {
    ...next,
    steps: list,
    steps_total: list.length,
    steps_done: list.filter((s) => s.done).length,
  };
}

/**
 * Roll back one failed write's fields: a field goes back to `before` only if
 * it still holds exactly what this write set (`after`), by identity. A field a
 * later write (or the server) has changed since is left alone.
 */
export function revertFields<T extends object>(
  now: T,
  before: Partial<T>,
  after: Partial<T>,
): T {
  const out = { ...now };
  for (const k of Object.keys(after) as (keyof T)[])
    if (Object.is(now[k], after[k])) out[k] = before[k] as T[keyof T];
  return out;
}

const ids = (steps: Step[]) => steps.map((s) => s.id).join("|");

/**
 * Roll back one failed write's steps, step by step, the same way: the step it
 * added goes, the step it deleted comes back where it was, the step it changed
 * goes back, its reorder is undone. Each only while untouched since.
 */
export function revertSteps(
  now: Step[],
  before: Step[],
  after: Step[],
): Step[] {
  const was = new Map(before.map((s) => [s.id, s]));
  const set = new Map(after.map((s) => [s.id, s]));
  const reordered =
    ids(now) === ids(after) &&
    ids(before) !== ids(after) &&
    [...ids(before).split("|")].sort().join() ===
      [...ids(after).split("|")].sort().join();
  let out = now.flatMap((s) => {
    const mine = set.get(s.id);
    if (!mine || !Object.is(s, mine)) return [s];
    const old = was.get(s.id);
    return old ? [old] : []; // added by this write: remove
  });
  before.forEach((s, i) => {
    if (set.has(s.id) || out.some((o) => o.id === s.id)) return;
    out.splice(Math.min(i, out.length), 0, s); // deleted by this write
  });
  if (reordered) {
    const at = new Map(before.map((s, i) => [s.id, i]));
    out = [...out].sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  }
  return out;
}

/** A step mutation's answer folded into the detail: the step plus the task's new progress/status. */
export function mergeStepResult(
  task: TaskDetail,
  { step, task: fresh }: StepMutation,
): TaskDetail {
  const known = task.steps.some((s) => s.id === step.id);
  return {
    ...task,
    ...fresh,
    steps: known
      ? task.steps.map((s) => (s.id === step.id ? step : s))
      : [...task.steps, step],
  };
}

/** Move `active` to the slot `over` holds (dnd-kit sortable semantics). */
export function reorderIds(ids: string[], active: string, over: string) {
  const from = ids.indexOf(active);
  const to = ids.indexOf(over);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, active);
  return next;
}

export type WaitingOn =
  { kind: "person"; personId: string } | { kind: "text"; text: string };

/** "Waiting on" is a person or free text, never both (the API rejects both). */
export function waitingFields(on: WaitingOn) {
  if (on.kind === "person") {
    return { waiting_on_person_id: on.personId, waiting_on_text: null };
  }
  return {
    waiting_on_person_id: null,
    waiting_on_text: on.text.trim() || null,
  };
}

export type Frequency = RecurrenceIn["frequency"];

export type RuleDraft = {
  frequency: Frequency;
  weekdays: number[];
  monthDay: number;
  start: string | null;
  end: string | null;
};

type RuleLike = {
  frequency: string;
  weekdays: number[];
  month_day: number | null;
  start_date: string | null;
  end_date: string | null;
};

/**
 * Editor state for a rule. A new rule starts as daily, with the work week
 * (WEEK_START, user test 9) and day 1 ready if you switch to weekly/monthly.
 */
export function draftFromRule(
  rule: RuleLike | null,
  weekStart?: string,
): RuleDraft {
  const frequency: Frequency =
    rule?.frequency === "weekly" || rule?.frequency === "monthly"
      ? rule.frequency
      : "daily";
  return {
    frequency,
    weekdays: rule?.weekdays.length ? [...rule.weekdays] : workWeek(weekStart),
    monthDay: rule?.month_day ?? 1,
    start: rule?.start_date ?? null,
    end: rule?.end_date ?? null,
  };
}

/** The request body for a draft, or why it can't be saved yet. */
export function ruleFromDraft(
  draft: RuleDraft,
): { ok: true; rule: Required<RecurrenceIn> } | { ok: false; error: string } {
  const weekly = draft.frequency === "weekly";
  const monthly = draft.frequency === "monthly";
  if (weekly && draft.weekdays.length === 0) {
    return { ok: false, error: "Pick at least one day" };
  }
  if (
    monthly &&
    !(
      Number.isInteger(draft.monthDay) &&
      draft.monthDay >= 1 &&
      draft.monthDay <= 31
    )
  ) {
    return { ok: false, error: "Day must be 1 to 31" };
  }
  if (draft.start && draft.end && draft.end < draft.start) {
    return { ok: false, error: "End date is before the start" };
  }
  return {
    ok: true,
    rule: {
      frequency: draft.frequency,
      weekdays: weekly ? [...draft.weekdays].sort((a, b) => a - b) : [],
      month_day: monthly ? draft.monthDay : null,
      start_date: draft.start,
      end_date: draft.end,
    },
  };
}

/** The toast after a move: the department matters as much as the space. */
export function movedLabel(
  to: { space: string; department: string | null },
  sameSpace: boolean,
): string {
  if (sameSpace) return `Moved to ${to.department ?? "No department"}`;
  return to.department
    ? `Moved to ${to.space} · ${to.department}`
    : `Moved to ${to.space}`;
}

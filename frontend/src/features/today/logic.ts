// Pure helpers for the Today page: labels and optimistic copies of the agenda.
// Which pins are done, which routine items fall on a day and what is "today"
// all come from the server; these only mirror a change until it answers.
import type { Agenda, DayOverview, Pin, Plan, Task } from "@/lib/api";
import {
  addDays,
  formatDayMonthLong,
  formatLongDate,
  formatTime,
  formatWeekday,
  parseISODate,
} from "@/lib/dates";

const weekday = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});

export type DayChip = { date: string; label: string; sub: string };

/** Today, Tomorrow, then "Sat 12"... for `count` days from the server's today. */
export function dayChips(today: string, count = 7): DayChip[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    const day = String(parseISODate(date).getUTCDate());
    const wd = weekday.format(parseISODate(date));
    if (i === 0) return { date, label: "Today", sub: `${wd} ${day}` };
    if (i === 1) return { date, label: "Tomorrow", sub: `${wd} ${day}` };
    return { date, label: wd, sub: day };
  });
}

/** "14:00" or "14:00–15:30". */
export function eventTimeRange(start: string, end: string | null): string {
  return end ? `${formatTime(start)}–${formatTime(end)}` : formatTime(start);
}

const sameTarget = (a: Pin, b: Pin) =>
  a.kind === b.kind &&
  (a.kind === "step" ? a.step_id === b.step_id : a.task_id === b.task_id);

/** A pin checked or unchecked (its done is its target's, so twins follow). */
export function withPinDone(agenda: Agenda, pinId: string, done: boolean) {
  const target = agenda.pins.find((p) => p.id === pinId);
  if (!target) return agenda;
  return {
    ...agenda,
    pins: agenda.pins.map((p) => (sameTarget(p, target) ? { ...p, done } : p)),
  };
}

export function withRoutineDone(agenda: Agenda, taskId: string, done: boolean) {
  return {
    ...agenda,
    routine: agenda.routine.map((r) =>
      r.task_id === taskId ? { ...r, done } : r,
    ),
  };
}

export function withoutPin(agenda: Agenda, pinId: string): Agenda {
  return { ...agenda, pins: agenda.pins.filter((p) => p.id !== pinId) };
}

/** Pins in the order `ids` gives, positions renumbered from 0. */
export function withPinOrder(agenda: Agenda, ids: string[]): Agenda {
  const byId = new Map(agenda.pins.map((p) => [p.id, p]));
  return {
    ...agenda,
    pins: ids.flatMap((id, position) => {
      const p = byId.get(id);
      return p ? [{ ...p, position }] : [];
    }),
  };
}

/**
 * The day's pin order with `newId` back where `oldId` was in `oldOrder`
 * (Undo of an unpin or a move). Pins gone since are skipped; pins added since
 * keep their place at the end.
 */
export function placeBack(
  currentIds: string[],
  oldOrder: string[],
  oldId: string,
  newId: string,
): string[] {
  const back = oldOrder
    .map((id) => (id === oldId ? newId : id))
    .filter((id) => currentIds.includes(id));
  return [...back, ...currentIds.filter((id) => !back.includes(id))];
}

/**
 * The dot on a day chip. Daily routines are left out: one would mark every
 * day busy. Done = every pin checked.
 */
export function dayState(
  o: DayOverview | undefined,
): "empty" | "busy" | "done" {
  if (!o) return "empty";
  // An open task due that day keeps it busy, pinned or not.
  if (o.pins > 0 && o.pins_done === o.pins && o.due === 0) return "done";
  return o.pins + o.events + o.birthdays + o.due > 0 ? "busy" : "empty";
}

const PLAN_LABELS: [keyof Plan, string][] = [
  ["overdue", "Overdue"],
  ["due", "Due this day"],
  ["soon", "Due soon"],
  ["waiting", "Time to nudge"],
  ["important", "High priority"],
  ["in_progress", "In progress"],
  ["other", "Everything else"],
];

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** The plan's non-empty groups, in order, keeping titles that match `query`. */
export function filterPlan(
  plan: Plan,
  query: string,
): { key: keyof Plan; label: string; tasks: Task[] }[] {
  const q = fold(query.trim());
  return PLAN_LABELS.map(([key, label]) => ({
    key,
    label,
    tasks: plan[key].filter((t) => !q || fold(t.title).includes(q)),
  })).filter((g) => g.tasks.length > 0);
}

/**
 * The toast after checking a task pin. Checking it finishes the whole task
 * (spec), even with steps left: say so (user test 6).
 */
export function pinDoneMessage(pin: Pin): string {
  const open = pin.open_steps;
  if (open <= 0) return "Done";
  return `Task done · ${open} ${open === 1 ? "step" : "steps"} still open`;
}

/**
 * The Today page heading. Today and Tomorrow keep the full date below; other
 * days are titled by their weekday, so the line below leaves it out
 * ("Saturday" / "12 December", not "Saturday" / "Saturday 12 December").
 */
export function dayHeading(date: string, today: string) {
  if (date === today) return { title: "Today", subtitle: formatLongDate(date) };
  if (date === addDays(today, 1))
    return { title: "Tomorrow", subtitle: formatLongDate(date) };
  return { title: formatWeekday(date), subtitle: formatDayMonthLong(date) };
}

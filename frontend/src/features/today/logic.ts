// Pure helpers for the Today page: labels and optimistic copies of the agenda.
// Which pins are done, which routine items fall on a day and what is "today"
// all come from the server; these only mirror a change until it answers.
import type { Agenda, Pin } from "@/lib/api";
import { addDays, formatTime, parseISODate } from "@/lib/dates";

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

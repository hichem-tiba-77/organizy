import type { Recurrence } from "@/lib/api";

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]; // ISO 1..7

/**
 * "Every day", "Weekdays", "Mon, Wed, Fri", "Monthly on day 15". Days are
 * listed in week order, and "Weekdays" is the configured work week (the first
 * five days from WEEK_START: Sun–Thu by default).
 */
export function describeRecurrence(
  rule: Pick<Recurrence, "frequency" | "weekdays" | "month_day">,
  weekStart?: string,
): string {
  if (rule.frequency === "daily") return "Every day";
  if (rule.frequency === "monthly") return `Monthly on day ${rule.month_day}`;
  const order = weekdaysFrom(weekStart).map((d) => d.value);
  const days = order.filter((d) => rule.weekdays.includes(d));
  if (days.length === 7) return "Every day";
  if (days.join() === workWeek(weekStart).join()) return "Weekdays";
  if (days.length === 1) return `Every ${DAY[days[0]]}`;
  return days.map((d) => DAY[d]).join(", ");
}

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
  value: n,
  short: DAY[n],
}));

const ISO_START: Record<string, number> = {
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  sunday: 7,
};

/** The work week: the first five days from WEEK_START (Sun–Thu by default). */
export function workWeek(weekStart: string | undefined): number[] {
  return weekdaysFrom(weekStart)
    .slice(0, 5)
    .map((d) => d.value);
}

/** The seven days in display order, starting on WEEK_START (default Sunday). */
export function weekdaysFrom(weekStart: string | undefined) {
  const start = ISO_START[weekStart ?? ""] ?? 7;
  return Array.from({ length: 7 }, (_, i) => WEEKDAYS[(start - 1 + i) % 7]);
}

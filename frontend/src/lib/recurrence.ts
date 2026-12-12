import type { Recurrence } from "@/lib/api";

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]; // ISO 1..7

/** "Every day", "Weekdays", "Mon, Wed, Fri", "Monthly on day 15". */
export function describeRecurrence(
  rule: Pick<Recurrence, "frequency" | "weekdays" | "month_day">,
): string {
  if (rule.frequency === "daily") return "Every day";
  if (rule.frequency === "monthly") return `Monthly on day ${rule.month_day}`;
  const days = [...rule.weekdays].sort((a, b) => a - b);
  if (days.length === 7) return "Every day";
  if (days.join() === "1,2,3,4,5") return "Weekdays";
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

/** The seven days in display order, starting on WEEK_START (default Sunday). */
export function weekdaysFrom(weekStart: string | undefined) {
  const start = ISO_START[weekStart ?? ""] ?? 7;
  return Array.from({ length: 7 }, (_, i) => WEEKDAYS[(start - 1 + i) % 7]);
}

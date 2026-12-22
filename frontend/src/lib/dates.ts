// Date helpers for display. "Today" always comes from the server (/api/meta or
// a response's `today`), never from the device clock: a phone in another time
// zone must still show Algiers' day. Plain dates are ISO "YYYY-MM-DD" strings.

const MS_PER_DAY = 86_400_000;

/** "2026-12-10" -> a Date at UTC midnight (no time-zone drift). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return toISODate(new Date(parseISODate(iso).getTime() + days * MS_PER_DAY));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (parseISODate(to).getTime() - parseISODate(from).getTime()) / MS_PER_DAY,
  );
}

const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
const weekdayShort = fmt({ weekday: "short" });
const weekdayLong = fmt({ weekday: "long" });
const dayMonth = fmt({ day: "numeric", month: "short" });
const dayMonthYear = fmt({ day: "numeric", month: "short", year: "numeric" });
const longDate = fmt({ weekday: "long", day: "numeric", month: "long" });
const dayMonthLong = fmt({ day: "numeric", month: "long" });

export const formatWeekdayShort = (iso: string) =>
  weekdayShort.format(parseISODate(iso));
export const formatWeekday = (iso: string) =>
  weekdayLong.format(parseISODate(iso));
/** "Thursday 10 December" */
export const formatLongDate = (iso: string) =>
  longDate.format(parseISODate(iso));

/** "10 December" (for a heading that already names the weekday). */
export const formatDayMonthLong = (iso: string) =>
  dayMonthLong.format(parseISODate(iso));

/** "3 Dec", or "3 Dec 2027" when not in `today`'s year. */
export function formatShortDate(iso: string, today: string): string {
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? dayMonth : dayMonthYear).format(parseISODate(iso));
}

export type DueTone = "overdue" | "today" | "soon" | "later";

/**
 * Label and tone for a due date relative to the server's today:
 * Yesterday/3d ago (overdue), Today, Tomorrow, a weekday within the week, else "3 Dec".
 * `done` items are never shown as overdue.
 */
export function describeDue(
  due: string,
  today: string,
  done = false,
): { label: string; tone: DueTone } {
  const diff = daysBetween(today, due);
  if (diff < 0) {
    const label = diff === -1 ? "Yesterday" : `${-diff} d ago`;
    return {
      label: done ? formatShortDate(due, today) : label,
      tone: done ? "later" : "overdue",
    };
  }
  if (diff === 0) return { label: "Today", tone: "today" };
  if (diff === 1) return { label: "Tomorrow", tone: "soon" };
  if (diff < 7) return { label: formatWeekdayShort(due), tone: "soon" };
  return { label: formatShortDate(due, today), tone: "later" };
}

/** "today", "yesterday", "12 d ago", "3 mo ago" for a past date (last contacted). */
export function formatAgo(iso: string, today: string): string {
  const diff = daysBetween(iso, today);
  if (diff < 0) return formatShortDate(iso, today);
  if (diff === 0) return "today";
  if (diff === 1) return "yesterday";
  if (diff < 60) return `${diff} d ago`;
  if (diff < 730) return `${Math.round(diff / 30)} mo ago`;
  return `${Math.round(diff / 365)} y ago`;
}

/** "14:00" from an API time "14:00:00". */
export const formatTime = (time: string) => time.slice(0, 5);

/** Greeting by hour of day (the device clock is fine for this: it is not a date rule). */
export function greeting(hour: number): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** The calendar day ("2026-12-10") of a UTC timestamp in the app's time zone (from /api/meta). */
export function localDate(timestamp: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(timestamp));
}

/**
 * When saved data arrived: "14:05", or "21 Dec, 14:05" on another day. A device
 * moment (not a task date), shown in the app's time zone.
 */
export function formatUpdatedAt(
  at: number,
  now = Date.now(),
  timeZone = "Africa/Algiers",
): string {
  const part = (options: Intl.DateTimeFormatOptions, ms: number) =>
    new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(ms);
  const time = part({ hour: "2-digit", minute: "2-digit" }, at);
  const day = (ms: number) => part({ day: "numeric", month: "short" }, ms);
  return day(at) === day(now) ? time : `${day(at)}, ${time}`;
}

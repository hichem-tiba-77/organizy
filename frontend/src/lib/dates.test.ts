import { describe, expect, it } from "vitest";

import {
  addDays,
  daysBetween,
  describeDue,
  formatAgo,
  formatLongDate,
  formatShortDate,
  formatTime,
  formatUpdatedAt,
  formatWeekday,
  formatWeekdayShort,
  greeting,
  localDate,
  parseISODate,
  toISODate,
} from "./dates";

const TODAY = "2026-12-10"; // a Thursday

describe("dates", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("counts whole days, ignoring DST and time zones", () => {
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween(TODAY, "2026-12-09")).toBe(-1);
  });

  it("describes due dates relative to the server's today", () => {
    expect(describeDue("2026-12-09", TODAY)).toEqual({
      label: "Yesterday",
      tone: "overdue",
    });
    expect(describeDue("2026-12-05", TODAY)).toEqual({
      label: "5 d ago",
      tone: "overdue",
    });
    expect(describeDue(TODAY, TODAY)).toEqual({
      label: "Today",
      tone: "today",
    });
    expect(describeDue("2026-12-11", TODAY)).toEqual({
      label: "Tomorrow",
      tone: "soon",
    });
    expect(describeDue("2026-12-14", TODAY)).toEqual({
      label: "Mon",
      tone: "soon",
    });
    expect(describeDue("2026-12-25", TODAY)).toEqual({
      label: "25 Dec",
      tone: "later",
    });
  });

  it("never marks a done item as overdue", () => {
    expect(describeDue("2026-12-03", TODAY, true)).toEqual({
      label: "3 Dec",
      tone: "later",
    });
  });

  it("adds the year only for other years", () => {
    expect(formatShortDate("2027-01-04", TODAY)).toBe("4 Jan 2027");
  });

  it("formats time since last contact", () => {
    expect(formatAgo(TODAY, TODAY)).toBe("today");
    expect(formatAgo("2026-12-09", TODAY)).toBe("yesterday");
    expect(formatAgo("2026-11-28", TODAY)).toBe("12 d ago");
    expect(formatAgo("2026-07-10", TODAY)).toBe("5 mo ago");
    expect(formatAgo("2023-12-01", TODAY)).toBe("3 y ago");
    expect(formatAgo("2026-12-12", TODAY)).toBe("12 Dec");
  });
});

describe("localDate", () => {
  it("is the calendar day in the app's time zone, not UTC's", () => {
    // 23:30 UTC on 9 Dec is 00:30 on 10 Dec in Algiers (UTC+1).
    expect(localDate("2026-12-09T23:30:00Z", "Africa/Algiers")).toBe(
      "2026-12-10",
    );
    expect(localDate("2026-12-09T22:30:00Z", "Africa/Algiers")).toBe(
      "2026-12-09",
    );
  });
});

// Run this file under any TZ (e.g. TZ=Pacific/Kiritimati, TZ=America/Los_Angeles):
// every expectation below must hold whatever the device's time zone is.
describe("plain dates never drift with the device's time zone", () => {
  it("parses to UTC midnight and round-trips the same day", () => {
    expect(parseISODate("2026-12-10").toISOString()).toBe(
      "2026-12-10T00:00:00.000Z",
    );
    for (const day of ["2026-01-01", "2026-12-31", "2028-02-29"]) {
      expect(toISODate(parseISODate(day))).toBe(day);
    }
  });

  it("names the weekday of the date itself", () => {
    expect(formatWeekday("2026-12-31")).toBe("Thursday");
    expect(formatWeekdayShort("2027-01-01")).toBe("Fri");
    expect(formatLongDate("2028-02-29")).toBe("Tuesday 29 February");
    expect(formatLongDate("2027-01-01")).toBe("Friday 1 January");
  });
});

describe("addDays and daysBetween at calendar edges", () => {
  it("handles Feb 29 in leap years and its absence otherwise", () => {
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("counts across year ends and leap years", () => {
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2027-01-01", "2028-01-01")).toBe(365);
    expect(daysBetween("2028-01-01", "2029-01-01")).toBe(366);
    // Algiers has no DST, but the device may: EU and US switch dates.
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
  });
});

describe("describeDue at calendar edges", () => {
  it("says Tomorrow and Yesterday across the year end", () => {
    expect(describeDue("2027-01-01", "2026-12-31")).toEqual({
      label: "Tomorrow",
      tone: "soon",
    });
    expect(describeDue("2026-12-31", "2027-01-01")).toEqual({
      label: "Yesterday",
      tone: "overdue",
    });
    expect(describeDue("2026-12-31", "2027-01-03")).toEqual({
      label: "3 d ago",
      tone: "overdue",
    });
  });

  it("says Tomorrow and Yesterday around Feb 29", () => {
    expect(describeDue("2028-02-29", "2028-02-28").label).toBe("Tomorrow");
    expect(describeDue("2028-02-29", "2028-03-01").label).toBe("Yesterday");
    expect(describeDue("2027-03-01", "2027-02-28").label).toBe("Tomorrow");
  });

  it("uses a weekday up to 6 days ahead, then a date (with the year if it changes)", () => {
    expect(describeDue("2027-01-04", "2026-12-29")).toEqual({
      label: "Mon",
      tone: "soon",
    });
    expect(describeDue("2027-01-05", "2026-12-29")).toEqual({
      label: "5 Jan 2027",
      tone: "later",
    });
  });

  it("shows a done item's past due date with its year when it differs", () => {
    expect(describeDue("2026-12-20", "2027-01-02", true)).toEqual({
      label: "20 Dec 2026",
      tone: "later",
    });
  });
});

describe("formatAgo thresholds", () => {
  it("switches from days to months at 60 days and to years at 730", () => {
    expect(formatAgo("2026-12-31", "2027-01-01")).toBe("yesterday");
    expect(formatAgo(addDays(TODAY, -59), TODAY)).toBe("59 d ago");
    expect(formatAgo(addDays(TODAY, -60), TODAY)).toBe("2 mo ago");
    expect(formatAgo(addDays(TODAY, -729), TODAY)).toBe("24 mo ago");
    expect(formatAgo(addDays(TODAY, -730), TODAY)).toBe("2 y ago");
  });

  it("shows a future date as a date, with the year if it differs", () => {
    expect(formatAgo("2027-01-02", "2026-12-31")).toBe("2 Jan 2027");
  });
});

describe("formatShortDate", () => {
  it("omits the year only for today's year", () => {
    expect(formatShortDate("2026-01-01", TODAY)).toBe("1 Jan");
    expect(formatShortDate("2025-12-31", TODAY)).toBe("31 Dec 2025");
  });
});

describe("localDate across the year end", () => {
  it("rolls a late-UTC timestamp into the next year in Algiers", () => {
    expect(localDate("2026-12-31T23:30:00Z", "Africa/Algiers")).toBe(
      "2027-01-01",
    );
    expect(localDate("2027-01-01T00:30:00+01:00", "Africa/Algiers")).toBe(
      "2027-01-01",
    );
  });
});

describe("formatTime and greeting", () => {
  it("drops the seconds from an API time", () => {
    expect(formatTime("14:00:00")).toBe("14:00");
    expect(formatTime("09:05")).toBe("09:05");
  });

  it("changes greeting at 5, 12 and 18", () => {
    expect(greeting(4)).toBe("Good night");
    expect(greeting(5)).toBe("Good morning");
    expect(greeting(11)).toBe("Good morning");
    expect(greeting(12)).toBe("Good afternoon");
    expect(greeting(17)).toBe("Good afternoon");
    expect(greeting(18)).toBe("Good evening");
  });
});

describe("formatUpdatedAt", () => {
  const at = Date.parse("2026-12-10T13:05:00Z");
  it("is a time today and adds the day after that (Algiers)", () => {
    expect(formatUpdatedAt(at, at + 60_000)).toBe("14:05");
    expect(formatUpdatedAt(at, at + 86_400_000)).toBe("10 Dec, 14:05");
  });
});

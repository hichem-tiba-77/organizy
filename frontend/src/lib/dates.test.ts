import { describe, expect, it } from "vitest";

import {
  addDays,
  daysBetween,
  describeDue,
  formatAgo,
  formatShortDate,
  localDate,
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

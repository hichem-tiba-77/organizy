import { describe, expect, it } from "vitest";

import { describeRecurrence, weekdaysFrom, workWeek } from "./recurrence";

describe("describeRecurrence", () => {
  it("names the common rules", () => {
    expect(
      describeRecurrence({ frequency: "daily", weekdays: [], month_day: null }),
    ).toBe("Every day");
    expect(
      describeRecurrence({
        frequency: "weekly",
        weekdays: [5, 1, 3],
        month_day: null,
      }),
    ).toBe("Mon, Wed, Fri");
    expect(
      describeRecurrence(
        { frequency: "weekly", weekdays: [1, 2, 3, 4, 5], month_day: null },
        "monday",
      ),
    ).toBe("Weekdays");
    expect(
      describeRecurrence({
        frequency: "weekly",
        weekdays: [7],
        month_day: null,
      }),
    ).toBe("Every Sun");
    expect(
      describeRecurrence({ frequency: "monthly", weekdays: [], month_day: 31 }),
    ).toBe("Monthly on day 31");
  });
});

describe("weekdaysFrom (the repeat picker follows WEEK_START)", () => {
  it("starts on Sunday by default", () => {
    expect(weekdaysFrom("sunday").map((d) => d.short)).toEqual([
      "Sun",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
    ]);
  });
  it("starts on Monday when configured", () => {
    expect(weekdaysFrom("monday")[0]).toEqual({ value: 1, short: "Mon" });
  });
  it("an unknown value falls back to Sunday", () => {
    expect(weekdaysFrom(undefined)[0].short).toBe("Sun");
  });
});

describe("the work week follows WEEK_START (user test 9: Sun–Thu in Algeria)", () => {
  it("is the first five days of the week", () => {
    expect(workWeek("sunday")).toEqual([7, 1, 2, 3, 4]);
    expect(workWeek("monday")).toEqual([1, 2, 3, 4, 5]);
    expect(workWeek(undefined)).toEqual([7, 1, 2, 3, 4]);
  });

  it("names it Weekdays, and lists other days in week order", () => {
    const weekly = (weekdays: number[]) => ({
      frequency: "weekly" as const,
      weekdays,
      month_day: null,
    });
    expect(describeRecurrence(weekly([4, 3, 2, 1, 7]), "sunday")).toBe(
      "Weekdays",
    );
    expect(describeRecurrence(weekly([1, 2, 3, 4, 5]), "sunday")).toBe(
      "Mon, Tue, Wed, Thu, Fri",
    );
    expect(describeRecurrence(weekly([7, 2]), "sunday")).toBe("Sun, Tue");
    expect(describeRecurrence(weekly([7, 2]), "monday")).toBe("Tue, Sun");
  });
});

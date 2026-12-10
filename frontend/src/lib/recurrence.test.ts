import { describe, expect, it } from "vitest";

import { describeRecurrence } from "./recurrence";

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
      describeRecurrence({
        frequency: "weekly",
        weekdays: [1, 2, 3, 4, 5],
        month_day: null,
      }),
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

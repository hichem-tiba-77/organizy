import { describe, expect, it } from "vitest";

import { nothingDue } from "./logic";

describe("nothingDue", () => {
  it("is empty when every date section has items", () => {
    expect(nothingDue({ overdue: 1, today: 2, week: 3 })).toBeNull();
  });

  it("names the empty sections in one line", () => {
    expect(nothingDue({ overdue: 0, today: 2, week: 3 })).toBe(
      "Nothing overdue.",
    );
    expect(nothingDue({ overdue: 0, today: 0, week: 3 })).toBe(
      "Nothing overdue or due today.",
    );
    expect(nothingDue({ overdue: 2, today: 0, week: 0 })).toBe(
      "Nothing due today or later this week.",
    );
    expect(nothingDue({ overdue: 0, today: 1, week: 0 })).toBe(
      "Nothing overdue or due later this week.",
    );
  });

  it("celebrates a clear week", () => {
    expect(nothingDue({ overdue: 0, today: 0, week: 0 })).toBe(
      "Nothing due this week. 🎉",
    );
  });
});

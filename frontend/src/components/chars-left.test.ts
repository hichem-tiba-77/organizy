import { describe, expect, it } from "vitest";

import { charsLeftLabel } from "./chars-left";

describe("charsLeftLabel", () => {
  it("says nothing until the last 10 characters", () => {
    expect(charsLeftLabel(0, 60)).toBeNull();
    expect(charsLeftLabel(49, 60)).toBeNull();
  });

  it("counts down near the limit, then names it", () => {
    expect(charsLeftLabel(50, 60)).toBe("10 characters left");
    expect(charsLeftLabel(59, 60)).toBe("1 character left");
    expect(charsLeftLabel(60, 60)).toBe("60 characters at most");
  });
});

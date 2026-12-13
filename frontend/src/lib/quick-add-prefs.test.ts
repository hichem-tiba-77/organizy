import { beforeEach, describe, expect, it } from "vitest";

import {
  keepOpen,
  lastSpace,
  rememberKeepOpen,
  rememberSpace,
} from "./quick-add-prefs";

describe("quick add preferences", () => {
  beforeEach(() => localStorage.clear());

  it("remembers the last space only while it still exists", () => {
    expect(lastSpace([{ id: "a" }])).toBeNull();
    rememberSpace("b");
    expect(lastSpace([{ id: "a" }, { id: "b" }])).toBe("b");
    expect(lastSpace([{ id: "a" }])).toBeNull();
  });

  it("keeps the keep-open choice, off by default", () => {
    expect(keepOpen()).toBe(false);
    rememberKeepOpen(true);
    expect(keepOpen()).toBe(true);
    rememberKeepOpen(false);
    expect(keepOpen()).toBe(false);
  });
});

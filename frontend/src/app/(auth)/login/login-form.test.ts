import { describe, expect, it } from "vitest";

import { safeNext } from "./login-form";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/people/123?tab=log")).toBe("/people/123?tab=log");
  });

  it("falls back to / for missing or foreign targets", () => {
    expect(safeNext(null)).toBe("/");
    expect(safeNext("https://evil.example.com")).toBe("/");
    expect(safeNext("//evil.example.com")).toBe("/");
    expect(safeNext("/\\evil.example.com")).toBe("/");
    expect(safeNext("/\t/evil.example.com")).toBe("/");
    expect(safeNext("/\n/evil.example.com")).toBe("/");
  });
});

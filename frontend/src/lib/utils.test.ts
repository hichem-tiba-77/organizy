import { describe, expect, it } from "vitest";

import { cn } from "./utils";

describe("cn", () => {
  it("keeps a colour next to a custom font size", () => {
    expect(cn("text-primary-foreground", "text-body")).toBe(
      "text-primary-foreground text-body",
    );
  });

  it("still resolves real conflicts", () => {
    expect(cn("text-meta", "text-body")).toBe("text-body");
    expect(cn("text-muted-text", "text-text")).toBe("text-text");
    expect(cn("shadow-card", "shadow-panel")).toBe("shadow-panel");
  });
});

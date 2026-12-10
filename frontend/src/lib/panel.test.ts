import { describe, expect, it } from "vitest";

import { closeAction, panelHref } from "./panel";

describe("panelHref", () => {
  it("adds the panel to the current query string", () => {
    expect(panelHref("/spaces/1", "view=board", "task", "abc")).toBe(
      "/spaces/1?view=board&task=abc",
    );
  });

  it("replaces an open panel", () => {
    expect(panelHref("/", "task=old", "task", "new")).toBe("/?task=new");
  });

  it("removes the panel and keeps the rest", () => {
    expect(panelHref("/spaces/1", "task=abc&view=board", "task", null)).toBe(
      "/spaces/1?view=board",
    );
  });

  it("drops the ? when nothing is left", () => {
    expect(panelHref("/", "task=abc", "task", null)).toBe("/");
  });
});

describe("closeAction", () => {
  it("goes back when this tab pushed the open panel", () => {
    expect(closeAction("/?task=a", "/?task=a")).toBe("back");
  });

  it("replaces the URL for a deep link (nothing pushed)", () => {
    expect(closeAction(null, "/?task=a")).toBe("replace");
  });

  it("replaces when the URL changed since the push (another page pushed a panel)", () => {
    expect(closeAction("/?task=a", "/spaces/1?task=b")).toBe("replace");
  });
});

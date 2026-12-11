import { describe, expect, it } from "vitest";

import { sharedText } from "./share";

const p = (o: Record<string, string>) => new URLSearchParams(o);

describe("sharedText (share target → a new idea's text)", () => {
  it("joins title, text and link on separate lines", () => {
    expect(
      sharedText(
        p({
          share_title: "Talk idea",
          share_text: "AI in clubs",
          share_url: "https://example.com/a",
        }),
      ),
    ).toBe("Talk idea\nAI in clubs\nhttps://example.com/a");
  });

  it("doesn't repeat a link or title already in the text (Chrome, WhatsApp)", () => {
    expect(
      sharedText(
        p({
          share_title: "Page",
          share_text: "Page https://example.com/a",
          share_url: "https://example.com/a",
        }),
      ),
    ).toBe("Page https://example.com/a");
  });

  it("is null when nothing was shared, and trims blanks", () => {
    expect(sharedText(p({}))).toBeNull();
    expect(sharedText(p({ share_text: "   " }))).toBeNull();
    expect(sharedText(p({ share_text: "  hi  " }))).toBe("hi");
  });

  it("keeps within the idea length limit", () => {
    expect(sharedText(p({ share_text: "x".repeat(5000) }), 2000)!.length).toBe(
      2000,
    );
  });
});

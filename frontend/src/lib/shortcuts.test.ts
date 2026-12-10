import { describe, expect, it } from "vitest";

import { shortcutFor } from "./shortcuts";

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
  key: k,
  code: "",
  repeat: false,
  isComposing: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("shortcutFor", () => {
  it("maps single keys when not typing", () => {
    expect(shortcutFor(key("n"), false)).toBe("new-task");
    expect(shortcutFor(key("t"), false)).toEqual({ go: "/today" });
    expect(shortcutFor(key("h"), false)).toEqual({ go: "/" });
    expect(shortcutFor(key("p"), false)).toEqual({ go: "/people" });
    expect(shortcutFor(key("i"), false)).toEqual({ go: "/ideas" });
    expect(shortcutFor(key("/"), false)).toBe("search");
    expect(shortcutFor(key("?", { shiftKey: true }), false)).toBe("help");
  });

  it("ignores single keys while typing or with modifiers", () => {
    expect(shortcutFor(key("n"), true)).toBeNull();
    expect(shortcutFor(key("t", { ctrlKey: true }), false)).toBeNull();
    expect(shortcutFor(key("/"), true)).toBeNull();
  });

  it("ignores repeats and IME composition", () => {
    expect(shortcutFor(key("t", { repeat: true }), false)).toBeNull();
    expect(shortcutFor(key("t", { isComposing: true }), false)).toBeNull();
  });

  it("finds Ctrl+K by key position on other layouts (Arabic)", () => {
    expect(
      shortcutFor(key("ن", { ctrlKey: true, code: "KeyK" } as never), true),
    ).toBe("palette");
  });

  it("opens the palette with Ctrl+K or Cmd+K, even while typing", () => {
    expect(shortcutFor(key("k", { ctrlKey: true }), true)).toBe("palette");
    expect(shortcutFor(key("K", { metaKey: true }), false)).toBe("palette");
  });
});

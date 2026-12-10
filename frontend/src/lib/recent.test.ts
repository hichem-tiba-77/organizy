import { describe, expect, it } from "vitest";

import { pushRecent, sanitizeRecent, type RecentItem } from "./recent";

const item = (id: string, type: RecentItem["type"] = "task"): RecentItem => ({
  type,
  id,
  title: id,
  href: `/x/${id}`,
});

describe("pushRecent", () => {
  it("puts the newest first and caps the list", () => {
    let list: RecentItem[] = [];
    for (const id of ["a", "b", "c"]) list = pushRecent(list, item(id), 2);
    expect(list.map((i) => i.id)).toEqual(["c", "b"]);
  });

  it("moves a revisited item to the top instead of duplicating it", () => {
    const list = pushRecent([item("b"), item("a")], {
      ...item("a"),
      title: "A2",
    });
    expect(list.map((i) => [i.id, i.title])).toEqual([
      ["a", "A2"],
      ["b", "b"],
    ]);
  });

  it("keeps the same id of another type apart", () => {
    const list = pushRecent([item("a", "task")], item("a", "person"));
    expect(list).toHaveLength(2);
  });
});

describe("sanitizeRecent (stored data may be old or edited)", () => {
  it("keeps only well-formed items", () => {
    expect(
      sanitizeRecent([
        null,
        {},
        { type: "planet", id: "x", title: "x", href: "/x" },
        { type: "task", id: 1, title: "x", href: "/x" },
        item("ok"),
      ]),
    ).toEqual([item("ok")]);
    expect(sanitizeRecent({ not: "a list" })).toEqual([]);
  });
});

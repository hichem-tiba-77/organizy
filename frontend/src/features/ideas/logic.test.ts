import { describe, expect, it } from "vitest";

import type { Idea } from "@/lib/api";

import {
  filterFromParams,
  matchesFilter,
  placeIdea,
  removeIdea,
  snippet,
  toColumns,
} from "./logic";

const idea = (id: string, over: Partial<Idea> = {}): Idea => ({
  id,
  text: id,
  space_id: null,
  status: "open",
  converted_task_id: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  ...over,
});

describe("filterFromParams", () => {
  it("defaults to every open idea", () => {
    expect(filterFromParams(new URLSearchParams())).toEqual({
      status: "open",
    });
  });

  it("reads a space, the inbox, or archived", () => {
    expect(filterFromParams(new URLSearchParams("space=s1"))).toEqual({
      status: "open",
      space_id: "s1",
    });
    expect(filterFromParams(new URLSearchParams("space=inbox"))).toEqual({
      status: "open",
      inbox: true,
    });
    expect(filterFromParams(new URLSearchParams("view=archived"))).toEqual({
      status: "archived",
    });
  });
});

describe("matchesFilter", () => {
  it("checks status, space and inbox", () => {
    const i = idea("a", { space_id: "s1" });
    expect(matchesFilter(i, { status: "open" })).toBe(true);
    expect(matchesFilter(i, { status: "open", space_id: "s1" })).toBe(true);
    expect(matchesFilter(i, { status: "open", space_id: "s2" })).toBe(false);
    expect(matchesFilter(i, { status: "open", inbox: true })).toBe(false);
    expect(matchesFilter(i, { status: "archived" })).toBe(false);
  });
});

describe("placeIdea (one idea in, out or moved; never the whole list)", () => {
  const a = idea("a", { created_at: "2026-12-03T10:00:00Z" });
  const b = idea("b", { created_at: "2026-12-02T10:00:00Z", space_id: "s1" });
  const c = idea("c", { created_at: "2026-12-01T10:00:00Z" });
  const open = { status: "open" } as const;

  it("puts an idea back in newest-first order (Undo of a delete)", () => {
    expect(placeIdea([a, c], open, b).map((i) => i.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("replaces the existing copy (an edit)", () => {
    const next = placeIdea([a, b, c], open, { ...b, text: "new" });
    expect(next.map((i) => i.text)).toEqual(["a", "new", "c"]);
  });

  it("takes it out of a list it no longer fits (archived, moved away)", () => {
    expect(
      placeIdea([a, b, c], open, { ...a, status: "archived" }).map((i) => i.id),
    ).toEqual(["b", "c"]);
    expect(
      placeIdea(
        [b],
        { status: "open", space_id: "s1" },
        { ...b, space_id: "s2" },
      ),
    ).toEqual([]);
  });

  it("leaves the rest alone: delete A, delete B, undo A keeps B out", () => {
    let list = [a, b, c];
    list = removeIdea(list, "a");
    list = removeIdea(list, "b");
    list = placeIdea(list, open, a);
    expect(list.map((i) => i.id)).toEqual(["a", "c"]);
    list = placeIdea(list, open, b);
    expect(list.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });
});

describe("snippet", () => {
  it("is the first line, shortened", () => {
    expect(snippet("Short idea\nmore")).toBe("Short idea");
    expect(snippet("x".repeat(50), 10)).toBe("xxxxxxxxx…");
  });
});

describe("toColumns (masonry that reads left to right)", () => {
  it("deals items across the columns in order", () => {
    expect(toColumns([1, 2, 3, 4, 5], 2)).toEqual([
      [1, 3, 5],
      [2, 4],
    ]);
    expect(toColumns([1, 2, 3, 4], 3)).toEqual([[1, 4], [2], [3]]);
  });

  it("gives empty columns when there are fewer items", () => {
    expect(toColumns([1], 3)).toEqual([[1], [], []]);
  });
});

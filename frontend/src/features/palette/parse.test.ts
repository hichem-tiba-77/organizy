import { describe, expect, it } from "vitest";

import { parseInput, parseQuickAdd } from "./parse";

const spaces = [
  { id: "h", name: "Horizon" },
  { id: "y", name: "Yacine Academy" },
  { id: "s", name: "Studies" },
  { id: "c", name: "Career" },
];
// Thursday 10 December 2026: the server's today.
const ctx = { spaces, today: "2026-12-10" };

describe("parseInput", () => {
  it("is a search without a quick-add prefix", () => {
    expect(parseInput("english coffee")).toEqual({
      mode: "search",
      query: "english coffee",
    });
    expect(parseInput("tea")).toEqual({ mode: "search", query: "tea" });
  });

  it("switches to quick add on t / s / e / i / p + space", () => {
    expect(parseInput("t Call the admin")).toEqual({
      mode: "add",
      kind: "task",
      rest: "Call the admin",
    });
    expect(parseInput("i ")).toEqual({ mode: "add", kind: "idea", rest: "" });
    expect(parseInput("P Sam")).toEqual({
      mode: "add",
      kind: "person",
      rest: "Sam",
    });
    expect(parseInput("e x").mode).toBe("add");
    expect(parseInput("s x").mode).toBe("add");
  });
});

describe("parseQuickAdd", () => {
  it("keeps plain text as the title", () => {
    expect(parseQuickAdd("task", "Book the room", ctx)).toEqual({
      title: "Book the room",
      errors: [],
    });
  });

  it("reads #space by name prefix, spaces and case ignored", () => {
    expect(parseQuickAdd("task", "Post reel #yacineac", ctx).spaceId).toBe("y");
    expect(parseQuickAdd("idea", "#hor workshop", ctx)).toMatchObject({
      title: "workshop",
      spaceId: "h",
    });
  });

  it("leaves an unknown #word or #number in the title", () => {
    expect(parseQuickAdd("task", "x #zzz", ctx)).toEqual({
      title: "x #zzz",
      errors: [],
    });
    expect(parseQuickAdd("task", "Fix bug #12", ctx).title).toBe("Fix bug #12");
  });

  it("reports an ambiguous #space, preferring an exact name", () => {
    const two = [...spaces, { id: "h2", name: "Home" }];
    expect(
      parseQuickAdd("task", "x #ho", { ...ctx, spaces: two }).errors,
    ).toEqual(["#ho matches more than one space"]);
    const club = [...spaces, { id: "hc", name: "Horizon Club" }];
    expect(
      parseQuickAdd("task", "x #horizon", { ...ctx, spaces: club }).spaceId,
    ).toBe("h");
  });

  it("doesn't read #space for steps or people", () => {
    expect(parseQuickAdd("person", "Sam #1", ctx).title).toBe("Sam #1");
    expect(parseQuickAdd("step", "Print #hor", ctx).title).toBe("Print #hor");
  });

  it("reads !priority", () => {
    expect(parseQuickAdd("task", "Fix !high", ctx).priority).toBe("high");
    expect(parseQuickAdd("task", "Fix !m", ctx).priority).toBe("medium");
    expect(parseQuickAdd("task", "Fix !low", ctx).priority).toBe("low");
  });

  it("reads today / tomorrow / weekdays from the server's today", () => {
    expect(parseQuickAdd("task", "a today", ctx).due).toBe("2026-12-10");
    expect(parseQuickAdd("task", "a tomorrow", ctx).due).toBe("2026-12-11");
    expect(parseQuickAdd("task", "a fri", ctx).due).toBe("2026-12-11");
    expect(parseQuickAdd("task", "a thu", ctx).due).toBe("2026-12-10");
    expect(parseQuickAdd("task", "a wednesday", ctx).due).toBe("2026-12-16");
  });

  it("leaves words like sun / sat / wed in the title", () => {
    expect(parseQuickAdd("task", "Watch the sun set", ctx)).toEqual({
      title: "Watch the sun set",
      errors: [],
    });
  });

  it("reads only the first date word", () => {
    expect(parseQuickAdd("task", "Plan friday call today", ctx)).toMatchObject({
      title: "Plan call today",
      due: "2026-12-11",
    });
  });

  it("only reads dates for tasks and events", () => {
    expect(parseQuickAdd("idea", "launch today", ctx)).toEqual({
      title: "launch today",
      errors: [],
    });
  });

  it("reads an event's time or time range", () => {
    expect(parseQuickAdd("event", "Club meeting tue 14:00", ctx)).toMatchObject(
      { title: "Club meeting", due: "2026-12-15", start: "14:00" },
    );
    expect(parseQuickAdd("event", "Call 9h-10h30", ctx)).toMatchObject({
      title: "Call",
      start: "09:00",
      end: "10:30",
    });
    expect(parseQuickAdd("event", "Talk 2pm", ctx).start).toBe("14:00");
    expect(parseQuickAdd("event", "Talk 2:30pm", ctx).start).toBe("14:30");
  });

  it("rejects impossible times and an end before the start", () => {
    expect(parseQuickAdd("event", "Talk 13pm", ctx).start).toBeUndefined();
    expect(parseQuickAdd("event", "Talk 14:", ctx).start).toBeUndefined();
    expect(parseQuickAdd("event", "Talk 15:00-14:00", ctx).errors).toEqual([
      "The end is before the start",
    ]);
  });

  it("needs a time for an event", () => {
    expect(parseQuickAdd("event", "Club meeting", ctx).errors).toEqual([
      "Add a time, e.g. 14:00",
    ]);
  });

  it("leaves numbers that are not times in the title", () => {
    expect(parseQuickAdd("task", "Print 20 posters", ctx).title).toBe(
      "Print 20 posters",
    );
  });

  it("reads ^task for a step's parent", () => {
    expect(parseQuickAdd("step", "Buy paper ^english", ctx)).toEqual({
      title: "Buy paper",
      taskQuery: "english",
      errors: [],
    });
  });
});

import { describe, expect, it } from "vitest";

import { dropTokens, parseInput, parseQuickAdd } from "./parse";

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

  const people = [
    { id: "a", full_name: "Sam Lee", nickname: null },
    { id: "b", full_name: "Samira Haddad", nickname: "Mira" },
    { id: "c", full_name: "Jo Brown", nickname: null },
  ];
  const withPeople = { ...ctx, people };

  it("reads @person by first name, nickname or name prefix", () => {
    expect(parseQuickAdd("task", "Call @jo", withPeople)).toEqual({
      title: "Call",
      personIds: ["c"],
      errors: [],
    });
    expect(parseQuickAdd("task", "Lunch @mira", withPeople).personIds).toEqual([
      "b",
    ]);
    expect(parseQuickAdd("task", "Ask @samlee", withPeople).personIds).toEqual([
      "a",
    ]);
  });

  it("prefers an exact name word over a prefix", () => {
    // "sam" is a whole word of Sam Lee and only a prefix of Samira.
    expect(parseQuickAdd("task", "Call @sam", withPeople).personIds).toEqual([
      "a",
    ]);
  });

  it("reports an ambiguous @person and keeps an unknown @word as text", () => {
    expect(parseQuickAdd("task", "Call @sa", withPeople).errors).toEqual([
      "@sa matches more than one person",
    ]);
    expect(parseQuickAdd("task", "Mail @nobody", withPeople)).toEqual({
      title: "Mail @nobody",
      errors: [],
    });
  });

  it("links each person once and reads @person only for tasks", () => {
    expect(
      parseQuickAdd("task", "Meet @jo and @JO", withPeople).personIds,
    ).toEqual(["c"]);
    expect(parseQuickAdd("idea", "Ask @jo", withPeople).title).toBe("Ask @jo");
  });

  it("can leave date words in the title (quick add sheet has date chips)", () => {
    expect(
      parseQuickAdd("task", "Prepare friday meeting !high", {
        ...ctx,
        dates: false,
      }),
    ).toEqual({
      title: "Prepare friday meeting",
      priority: "high",
      errors: [],
    });
  });
});

describe("dropTokens", () => {
  const two = {
    ...ctx,
    spaces: [...spaces, { id: "s2", name: "Sport" }],
  };

  it("drops the words that set the picked field, and only those", () => {
    expect(dropTokens("Print posters !high #hor @jo", "priority", ctx)).toBe(
      "Print posters #hor @jo",
    );
    expect(dropTokens("Print posters !high #hor @jo", "spaceId", ctx)).toBe(
      "Print posters !high @jo",
    );
  });

  it("drops an ambiguous #space but keeps unknown #words and !words", () => {
    expect(dropTokens("Gym #s", "spaceId", two)).toBe("Gym ");
    expect(dropTokens("Room #12 #nowhere", "spaceId", two)).toBe(
      "Room #12 #nowhere",
    );
    expect(dropTokens("Wow !great", "priority", ctx)).toBe("Wow !great");
  });

  it("keeps the text as typed otherwise", () => {
    expect(dropTokens("", "priority", ctx)).toBe("");
    expect(dropTokens("!low first", "priority", ctx)).toBe("first");
  });
});

import { describe, expect, it } from "vitest";

import type { Agenda, Pin } from "@/lib/api";

import {
  dayChips,
  eventTimeRange,
  placeBack,
  withPinDone,
  withPinOrder,
  withRoutineDone,
  withoutPin,
} from "./logic";

const pin = (id: string, over: Partial<Pin> = {}): Pin => ({
  id,
  date: "2026-12-10",
  position: 0,
  kind: "task",
  task_id: `t-${id}`,
  step_id: null,
  title: id,
  task_title: null,
  space_id: "s",
  space_archived: false,
  done: false,
  ...over,
});

const agenda = (over: Partial<Agenda> = {}): Agenda => ({
  date: "2026-12-10",
  is_today: true,
  events: [],
  birthdays: [],
  routine: [
    {
      task_id: "r1",
      title: "Study",
      space_id: "s",
      date: "2026-12-10",
      done: false,
    },
  ],
  pins: [pin("a"), pin("b", { position: 1 }), pin("c", { position: 2 })],
  suggestions: [],
  previous_day_unfinished: 0,
  ...over,
});

describe("dayChips", () => {
  it("labels today, tomorrow, then weekday + day for the next days", () => {
    // 10 Dec 2026 is a Thursday.
    expect(dayChips("2026-12-10", 4)).toEqual([
      { date: "2026-12-10", label: "Today", sub: "Thu 10" },
      { date: "2026-12-11", label: "Tomorrow", sub: "Fri 11" },
      { date: "2026-12-12", label: "Sat", sub: "12" },
      { date: "2026-12-13", label: "Sun", sub: "13" },
    ]);
  });
});

describe("eventTimeRange", () => {
  it("shows start, or start–end", () => {
    expect(eventTimeRange("14:00:00", null)).toBe("14:00");
    expect(eventTimeRange("14:00:00", "15:30:00")).toBe("14:00–15:30");
  });
});

describe("optimistic agenda patches", () => {
  it("checks a pin", () => {
    const next = withPinDone(agenda(), "b", true);
    expect(next.pins.map((p) => p.done)).toEqual([false, true, false]);
  });

  it("checks a pinned step: every pin of that step follows", () => {
    const a = agenda({
      pins: [pin("x", { kind: "step", step_id: "st" }), pin("y")],
    });
    expect(withPinDone(a, "x", true).pins[0].done).toBe(true);
  });

  it("checks a routine occurrence", () => {
    expect(withRoutineDone(agenda(), "r1", true).routine[0].done).toBe(true);
  });

  it("removes a pin", () => {
    expect(withoutPin(agenda(), "b").pins.map((p) => p.id)).toEqual(["a", "c"]);
  });

  it("reorders pins and renumbers their positions", () => {
    const next = withPinOrder(agenda(), ["c", "a", "b"]);
    expect(next.pins.map((p) => [p.id, p.position])).toEqual([
      ["c", 0],
      ["a", 1],
      ["b", 2],
    ]);
  });
});

describe("placeBack (Undo puts a pin back where it was)", () => {
  it("puts the re-created pin at its old place", () => {
    // b was unpinned, then re-created as b2 (the server appends it).
    expect(placeBack(["a", "c", "b2"], ["a", "b", "c"], "b", "b2")).toEqual([
      "a",
      "b2",
      "c",
    ]);
  });

  it("keeps the same id after a move and back", () => {
    expect(placeBack(["b", "c", "a"], ["a", "b", "c"], "a", "a")).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("ignores pins gone since, and keeps new ones at the end", () => {
    expect(placeBack(["a", "d", "b2"], ["a", "b", "c"], "b", "b2")).toEqual([
      "a",
      "b2",
      "d",
    ]);
  });
});

import { describe, expect, it } from "vitest";

import type { Agenda, DayOverview, Pin, Plan, Task } from "@/lib/api";

import {
  dayChips,
  dayHeading,
  dayState,
  eventTimeRange,
  filterPlan,
  pinDoneMessage,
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
  priority: "medium",
  open_steps: 0,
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

describe("dayState (the dot on a day chip)", () => {
  const day = (over: Partial<DayOverview> = {}): DayOverview => ({
    date: "2026-12-10",
    events: 0,
    birthdays: 0,
    routine: 0,
    routine_done: 0,
    pins: 0,
    pins_done: 0,
    due: 0,
    ...over,
  });
  it("a daily routine alone doesn't mark every day busy", () => {
    expect(dayState(day({ routine: 2 }))).toBe("empty");
  });
  it("pins, events or birthdays make a day busy", () => {
    expect(dayState(day({ pins: 2, pins_done: 1 }))).toBe("busy");
    expect(dayState(day({ events: 1 }))).toBe("busy");
    expect(dayState(day({ birthdays: 1 }))).toBe("busy");
  });
  it("an open task due that day makes it busy (user test polish)", () => {
    expect(dayState(day({ due: 1 }))).toBe("busy");
  });
  it("not done while a due task is still open, even with all pins checked", () => {
    expect(dayState(day({ pins: 1, pins_done: 1, due: 1 }))).toBe("busy");
  });
  it("done when every pin is checked, whatever the routine", () => {
    expect(dayState(day({ pins: 2, pins_done: 2, routine: 1 }))).toBe("done");
  });
  it("no data is empty", () => {
    expect(dayState(undefined)).toBe("empty");
  });
});

describe("filterPlan", () => {
  const task = (title: string) => ({ id: title, title }) as Task;
  const plan = {
    overdue: [task("Send recap email")],
    due: [],
    soon: [task("Print posters")],
    waiting: [],
    important: [task("Book the room")],
    in_progress: [],
    other: [task("Poster draft")],
  } as unknown as Plan;
  it("keeps non-empty groups in order with their labels", () => {
    expect(filterPlan(plan, "").map((g) => g.label)).toEqual([
      "Overdue",
      "Due soon",
      "High priority",
      "Everything else",
    ]);
  });
  it("filters by title, ignoring case and accents", () => {
    const groups = filterPlan(plan, "POSTÉR");
    expect(groups.flatMap((g) => g.tasks.map((t) => t.title))).toEqual([
      "Print posters",
      "Poster draft",
    ]);
  });
});

describe("pinDoneMessage (user test 6)", () => {
  it("says when a checked task still had open steps", () => {
    expect(pinDoneMessage(pin("a", { open_steps: 0 }))).toBe("Done");
    expect(pinDoneMessage(pin("a", { open_steps: 1 }))).toBe(
      "Task done · 1 step still open",
    );
    expect(pinDoneMessage(pin("a", { open_steps: 2 }))).toBe(
      "Task done · 2 steps still open",
    );
  });
});

describe("dayHeading (Today page title)", () => {
  const today = "2026-12-10"; // a Thursday
  it("today and tomorrow keep the full date below", () => {
    expect(dayHeading(today, today)).toEqual({
      title: "Today",
      subtitle: "Thursday 10 December",
    });
    expect(dayHeading("2026-12-11", today).title).toBe("Tomorrow");
  });
  it("a later day names its weekday once (user test polish)", () => {
    expect(dayHeading("2026-12-12", today)).toEqual({
      title: "Saturday",
      subtitle: "12 December",
    });
  });
});

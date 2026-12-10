import { describe, expect, it } from "vitest";

import type { Department, Task } from "@/lib/api";

import {
  applyLayout,
  buildColumns,
  layoutOf,
  moveInLayout,
  NO_DEPARTMENT,
} from "./board";

const dept = (id: string, position: number): Department => ({
  id,
  space_id: "s",
  name: id,
  position,
});
const task = (id: string, over: Partial<Task> = {}): Task =>
  ({
    id,
    space_id: "s",
    department_id: null,
    title: id,
    status: "todo",
    position: 0,
    is_recurring: false,
    ...over,
  }) as Task;

describe("board", () => {
  it("groups by department in order, done apart, recurring left out", () => {
    const cols = buildColumns(
      [
        task("a", { department_id: "d2", position: 1 }),
        task("b", { department_id: "d2", position: 0 }),
        task("c", { status: "done" }),
        task("r", { is_recurring: true }),
        task("x", { department_id: "deleted-dept" }),
      ],
      [dept("d2", 1), dept("d1", 0)],
    );
    expect(cols.map((c) => c.key)).toEqual(["d1", "d2", NO_DEPARTMENT]);
    expect(cols[1].open.map((t) => t.id)).toEqual(["b", "a"]);
    expect(cols[2].open.map((t) => t.id)).toEqual(["x"]);
    expect(cols[2].done.map((t) => t.id)).toEqual(["c"]);
  });

  it("reorders inside a column", () => {
    const layout = { d1: ["a", "b", "c"], none: [] };
    expect(moveInLayout(layout, "c", "a").d1).toEqual(["c", "a", "b"]);
    expect(moveInLayout(layout, "a", "c").d1).toEqual(["b", "c", "a"]);
  });

  it("moves across columns, onto a task or an empty column", () => {
    const layout = { d1: ["a", "b"], d2: ["c"], none: [] };
    const onTask = moveInLayout(layout, "a", "c");
    expect(onTask).toEqual({ d1: ["b"], d2: ["a", "c"], none: [] });
    const onEmpty = moveInLayout(layout, "b", "none");
    expect(onEmpty.none).toEqual(["b"]);
    expect(onEmpty.d1).toEqual(["a"]);
  });

  it("applies a layout to the task list", () => {
    const tasks = [
      task("a", { department_id: "d1" }),
      task("b", { department_id: "d1", position: 1 }),
    ];
    const out = applyLayout(tasks, { d1: ["b"], none: ["a"] });
    expect(out.find((t) => t.id === "a")).toMatchObject({
      department_id: null,
      position: 0,
    });
    expect(out.find((t) => t.id === "b")).toMatchObject({
      department_id: "d1",
      position: 0,
    });
    expect(layoutOf(buildColumns(out, [dept("d1", 0)]))).toEqual({
      d1: ["b"],
      none: ["a"],
    });
  });
});

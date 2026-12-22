import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { hideId, installHiding, pruneHidden, unhideId } from "./hidden";

const hidden = new Set(["t1"]);

describe("pruneHidden (an item waiting to be deleted leaves every view)", () => {
  it("drops list items whose id or task_id is hidden, at any depth", () => {
    const data = {
      today: "2026-12-10",
      overdue: [{ task_id: "t1" }, { task_id: "t2" }],
      active: [{ id: "t1" }, { id: "t2" }],
      preview: { items: [{ kind: "step", task_id: "t1", step_id: "s1" }] },
    };
    expect(pruneHidden(data, hidden)).toEqual({
      today: "2026-12-10",
      overdue: [{ task_id: "t2" }],
      active: [{ id: "t2" }],
      preview: { items: [] },
    });
  });

  it("returns the same object when nothing is hidden there (no re-render, no loop)", () => {
    const data = { list: [{ id: "a" }], n: 1 };
    expect(pruneHidden(data, hidden)).toBe(data);
    expect(pruneHidden(data, new Set())).toBe(data);
  });

  it("leaves a hidden item's own detail whole (its steps stay for Undo)", () => {
    const detail = { id: "t1", steps: [{ id: "s1", task_id: "t1" }] };
    expect(pruneHidden(detail, hidden)).toBe(detail);
  });

  it("leaves primitives and arrays of ids alone", () => {
    const ids = ["t1", "t2"];
    expect(pruneHidden(ids, hidden)).toBe(ids);
    expect(pruneHidden(null, hidden)).toBeNull();
  });
});

describe("hiding in the query cache", () => {
  it("prunes cached views, data arriving later, and refetches them on unhide", () => {
    const qc = new QueryClient();
    const stop = installHiding(qc);
    qc.setQueryData(["dashboard"], { active: [{ id: "x1" }, { id: "x2" }] });
    qc.setQueryData(["person", "p"], { tasks: [{ id: "x2" }] });

    hideId(qc, "x1");
    expect(qc.getQueryData(["dashboard"])).toEqual({ active: [{ id: "x2" }] });

    // A refetch lands while x1 is still hidden: pruned again.
    qc.setQueryData(["agenda", "d"], { pins: [{ id: "p1", task_id: "x1" }] });
    expect(qc.getQueryData(["agenda", "d"])).toEqual({ pins: [] });

    unhideId(qc, "x1");
    const state = (key: unknown[]) =>
      qc.getQueryCache().find({ queryKey: key })!.state;
    expect(state(["dashboard"]).isInvalidated).toBe(true);
    expect(state(["agenda", "d"]).isInvalidated).toBe(true);
    expect(state(["person", "p"]).isInvalidated).toBe(false); // never touched
    stop();
  });

  it("Undo puts the item back at once, without a refetch (offline)", () => {
    const qc = new QueryClient();
    const stop = installHiding(qc);
    qc.setQueryData(["dashboard"], { active: [{ id: "u1" }, { id: "u2" }] });
    hideId(qc, "u1");
    unhideId(qc, "u1", true);
    expect(qc.getQueryData(["dashboard"])).toEqual({
      active: [{ id: "u1" }, { id: "u2" }],
    });
    hideId(qc, "u1");
    unhideId(qc, "u1"); // sent: it stays away
    expect(qc.getQueryData(["dashboard"])).toEqual({ active: [{ id: "u2" }] });
    stop();
  });
});

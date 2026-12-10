import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDeferredQueue } from "./deferred";

describe("createDeferredQueue (delete after the Undo window)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("runs a job once its delay has passed", () => {
    const q = createDeferredQueue(5000);
    const run = vi.fn();
    q.schedule("a", run);
    vi.advanceTimersByTime(4999);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledOnce();
    expect(q.pending()).toEqual([]);
  });

  it("cancel (Undo) drops the job", () => {
    const q = createDeferredQueue(5000);
    const run = vi.fn();
    q.schedule("a", run);
    expect(q.cancel("a")).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(run).not.toHaveBeenCalled();
    expect(q.cancel("a")).toBe(false);
  });

  it("flush runs every waiting job now, once", () => {
    const q = createDeferredQueue(5000);
    const a = vi.fn();
    const b = vi.fn();
    q.schedule("a", a);
    q.schedule("b", b);
    q.flush();
    vi.advanceTimersByTime(10_000);
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it("scheduling the same id again replaces the job", () => {
    const q = createDeferredQueue(5000);
    const first = vi.fn();
    const second = vi.fn();
    q.schedule("a", first);
    q.schedule("a", second);
    vi.advanceTimersByTime(5000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});

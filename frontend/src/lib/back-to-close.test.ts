import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useBackToClose } from "./back-to-close";

class FakeWatcher {
  static all: FakeWatcher[] = [];
  onclose: (() => void) | null = null;
  destroyed = false;
  constructor() {
    FakeWatcher.all.push(this);
  }
  destroy() {
    this.destroyed = true;
  }
  /** What the browser does on the back gesture. */
  back() {
    if (!this.destroyed) this.onclose?.();
  }
}

afterEach(() => {
  FakeWatcher.all = [];
  delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
});

describe("useBackToClose", () => {
  it("Back closes an open sheet", () => {
    (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
    const close = vi.fn();
    renderHook(() => useBackToClose(true, close));
    expect(FakeWatcher.all).toHaveLength(1);
    FakeWatcher.all[0].back();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closing the sheet another way gives Back back to the page", () => {
    (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
    const close = vi.fn();
    const { rerender } = renderHook(({ open }) => useBackToClose(open, close), {
      initialProps: { open: true },
    });
    rerender({ open: false });
    expect(FakeWatcher.all[0].destroyed).toBe(true);
    FakeWatcher.all[0].back();
    expect(close).not.toHaveBeenCalled();
  });

  it("does nothing while closed, or where CloseWatcher is missing", () => {
    (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
    renderHook(() => useBackToClose(false, () => {}));
    expect(FakeWatcher.all).toHaveLength(0);
    delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
    expect(() =>
      renderHook(() => useBackToClose(true, () => {})),
    ).not.toThrow();
  });
});

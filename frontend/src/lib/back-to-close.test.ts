import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useBackClosableOpen, useBackToClose } from "./back-to-close";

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

describe("useBackClosableOpen (menus, popovers)", () => {
  it("uncontrolled: opening then Back closes it and tells the caller", () => {
    (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
    const onOpenChange = vi.fn();
    const { result } = renderHook(() =>
      useBackClosableOpen(undefined, false, onOpenChange),
    );
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => FakeWatcher.all[0].back());
    expect(result.current[0]).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("controlled: Back asks the owner to close; the owner decides", () => {
    (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
    const onOpenChange = vi.fn();
    const { result } = renderHook(() =>
      useBackClosableOpen(true, undefined, onOpenChange),
    );
    act(() => FakeWatcher.all[0].back());
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(result.current[0]).toBe(true); // still the owner's value
  });
});

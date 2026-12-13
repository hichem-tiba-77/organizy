import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useAnySheetOpen, useSheetOpen } from "./open-sheets";

describe("open sheets", () => {
  it("is true while any sheet is open", () => {
    const any = renderHook(() => useAnySheetOpen());
    expect(any.result.current).toBe(false);

    const a = renderHook(({ open }) => useSheetOpen(open), {
      initialProps: { open: true },
    });
    const b = renderHook(({ open }) => useSheetOpen(open), {
      initialProps: { open: true },
    });
    expect(any.result.current).toBe(true);

    act(() => a.rerender({ open: false }));
    expect(any.result.current).toBe(true);

    act(() => b.unmount());
    expect(any.result.current).toBe(false);
  });
});

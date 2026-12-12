import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useSingleFlight } from "./single-flight";

describe("useSingleFlight", () => {
  it("ignores a second run while the first is saving, then allows the next", async () => {
    const { result } = renderHook(() => useSingleFlight());
    let finish!: () => void;
    const save = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    act(() => {
      result.current[0](save);
      result.current[0](save); // the double tap
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current[1]).toBe(true);
    await act(async () => finish());
    expect(result.current[1]).toBe(false);
    act(() => result.current[0](save));
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("a failed save frees it again", async () => {
    const { result } = renderHook(() => useSingleFlight());
    await act(async () => {
      result.current[0](() => Promise.reject(new Error("409")));
    });
    const save = vi.fn(() => Promise.resolve());
    act(() => result.current[0](save));
    expect(save).toHaveBeenCalledTimes(1);
  });
});

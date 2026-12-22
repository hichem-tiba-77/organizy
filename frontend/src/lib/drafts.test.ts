import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";

import { clearDrafts, useDraft } from "./drafts";

beforeEach(clearDrafts);

it("keeps the text of a closed field, per field, until it is saved", () => {
  const first = renderHook(() => useDraft("step:t1"));
  act(() => first.result.current[1]("Buy pa"));
  first.unmount();

  const again = renderHook(({ k }) => useDraft(k), {
    initialProps: { k: "step:t1" },
  });
  expect(again.result.current[0]).toBe("Buy pa");
  again.rerender({ k: "step:t2" });
  expect(again.result.current[0]).toBe("");
  again.rerender({ k: "step:t1" });
  expect(again.result.current[0]).toBe("Buy pa");
  act(() => again.result.current[1](""));
  again.unmount();
  expect(renderHook(() => useDraft("step:t1")).result.current[0]).toBe("");
});

it("a failed save gives the text back only when nothing newer was typed", () => {
  const { result } = renderHook(() => useDraft("note:p1"));
  act(() => result.current[1]((now) => now || "A"));
  expect(result.current[0]).toBe("A");
  act(() => result.current[1]("B"));
  act(() => result.current[1]((now) => now || "A"));
  expect(result.current[0]).toBe("B");
});

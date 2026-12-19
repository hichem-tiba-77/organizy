import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, type Pin } from "@/lib/api";

import { pinOf, useTodayPin } from "./card-actions";

const TODAY = "2026-12-10";
const m = vi.hoisted(() => ({
  pins: [] as unknown[],
  create: vi.fn(),
  remove: vi.fn(),
  deleteDates: [] as (string | undefined)[],
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/panel", () => ({ useOpenPanel: () => vi.fn() }));
vi.mock("@/features/meta/api", () => ({ useToday: () => TODAY }));
vi.mock("@/features/tasks/api", () => ({
  useCompleteTask: () => ({ mutate: vi.fn() }),
  useReopenTask: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/features/today/api", () => ({
  useAgenda: () => ({ data: { pins: m.pins }, isPending: false }),
  useCreatePin: () => ({ mutate: m.create, isPending: false }),
  useDeletePin: (date?: string) => {
    m.deleteDates.push(date);
    return { mutate: m.remove, isPending: false };
  },
}));

const pin = (id: string, task_id: string, step_id: string | null) =>
  ({ id, task_id, step_id }) as Pin;

describe("pinOf (is it on Today?)", () => {
  const pins = [pin("p-step", "t-1", "s-1"), pin("p-other", "t-2", null)];

  it("a task counts as pinned only by its own pin, not a step's", () => {
    expect(pinOf(pins, { task_id: "t-1" })).toBeUndefined();
    expect(pinOf(pins, { task_id: "t-2" })?.id).toBe("p-other");
  });

  it("finds a step's pin", () => {
    expect(pinOf(pins, { step_id: "s-1" })?.id).toBe("p-step");
    expect(pinOf(pins, { step_id: "s-2" })).toBeUndefined();
  });

  it("nothing is pinned while Today hasn't loaded", () => {
    expect(pinOf(undefined, { task_id: "t-1" })).toBeUndefined();
  });
});

describe("useTodayPin (task sheet toggle, user test 7)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.pins = [];
    m.deleteDates = [];
  });

  /** The Undo of the last success toast. */
  const undo = () => {
    const opts = vi.mocked(toast.success).mock.calls.at(-1)?.[1] as unknown as {
      action: { onClick: () => void };
    };
    act(() => opts.action.onClick());
  };

  it("not pinned: pins the target to today", () => {
    const { result } = renderHook(() => useTodayPin({ task_id: "t-1" }));
    expect(result.current.pinned).toBe(false);
    act(() => result.current.toggle());
    expect(m.create).toHaveBeenCalledWith(
      { date: TODAY, task_id: "t-1" },
      expect.anything(),
    );
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("pinned: removes that pin, and Undo pins it again", () => {
    m.pins = [pin("p-1", "t-1", null)];
    const { result } = renderHook(() => useTodayPin({ task_id: "t-1" }));
    expect(result.current.pinned).toBe(true);

    act(() => result.current.toggle());
    expect(m.remove).toHaveBeenCalledWith("p-1", expect.anything());
    act(() => m.remove.mock.calls[0][1].onSuccess());
    expect(toast.success).toHaveBeenCalledWith(
      "Removed from Today",
      expect.anything(),
    );

    undo();
    expect(m.create).toHaveBeenCalledWith(
      { date: TODAY, task_id: "t-1" },
      expect.anything(),
    );
  });

  it("a failed Undo is not silent", () => {
    m.pins = [pin("p-1", "t-1", "s-1")];
    const { result } = renderHook(() => useTodayPin({ step_id: "s-1" }));
    act(() => result.current.toggle());
    act(() => m.remove.mock.calls[0][1].onSuccess());
    undo();

    const { onError } = m.create.mock.calls[0][1];
    act(() => onError(new ApiError(409, "conflict")));
    expect(toast.error).toHaveBeenCalledWith("Already on Today");
  });

  it("every unpin knows the day, so Today's list updates at once", () => {
    renderHook(() => useTodayPin({ task_id: "t-1" }));
    expect(m.deleteDates.length).toBeGreaterThan(0);
    expect(m.deleteDates.every((d) => d === TODAY)).toBe(true);
  });
});

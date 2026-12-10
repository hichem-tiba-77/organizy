import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toasts = vi.hoisted(() => ({
  shown: [] as { msg: string; undo?: () => void }[],
  errors: [] as string[],
}));
vi.mock("sonner", () => {
  const toast = (msg: string, o?: { action?: { onClick: () => void } }) => {
    toasts.shown.push({ msg, undo: o?.action?.onClick });
  };
  toast.error = (msg: string) => toasts.errors.push(msg);
  toast.dismiss = () => {};
  return { toast };
});

import { ApiError } from "@/lib/api";

import { deleteLater } from "./delete-later";

const qc = new QueryClient();
const setup = (send: () => Promise<unknown>) => {
  const spies = { send: vi.fn(send), refresh: vi.fn(), onSent: vi.fn() };
  deleteLater({
    queryClient: qc,
    id: crypto.randomUUID(),
    what: "task",
    ...spies,
  });
  return spies;
};

beforeEach(() => {
  vi.useFakeTimers();
  toasts.shown.length = 0;
  toasts.errors.length = 0;
});
afterEach(() => vi.useRealTimers());

describe("deleteLater (decision 27)", () => {
  it("waits for the Undo window, then sends", async () => {
    const s = setup(() => Promise.resolve());
    expect(toasts.shown[0].msg).toBe("Task deleted");
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.send).toHaveBeenCalledOnce();
    expect(s.onSent).toHaveBeenCalledOnce();
    expect(s.refresh).toHaveBeenCalledOnce();
  });

  it("Undo cancels the send and refreshes", async () => {
    const s = setup(() => Promise.resolve());
    toasts.shown[0].undo!();
    await vi.advanceTimersByTimeAsync(7000);
    expect(s.send).not.toHaveBeenCalled();
    expect(s.refresh).toHaveBeenCalledOnce();
  });

  it("an item already gone (404) counts as deleted", async () => {
    const s = setup(() => Promise.reject(new ApiError(404, null)));
    await vi.advanceTimersByTimeAsync(6000);
    expect(s.onSent).toHaveBeenCalledOnce();
    expect(toasts.errors).toEqual([]);
  });

  it("a failed send says so and brings the item back", async () => {
    const s = setup(() => Promise.reject(new ApiError(500, null)));
    await vi.advanceTimersByTimeAsync(6000);
    expect(s.onSent).not.toHaveBeenCalled();
    expect(toasts.errors[0]).toMatch(/^Couldn’t delete the task/);
    expect(s.refresh).toHaveBeenCalledOnce();
  });
});

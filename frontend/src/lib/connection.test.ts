import { onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { probe, reportUnreachable, watchConnection } from "./connection";

const health = vi.fn<() => Promise<Response>>();
const up = () => Promise.resolve(new Response("{}", { status: 200 }));
const down = () => Promise.reject(new TypeError("Failed to fetch"));
let stop: () => void;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", health);
  health.mockReset().mockImplementation(up);
  stop = watchConnection();
  await vi.advanceTimersByTimeAsync(0);
  health.mockClear();
});
afterEach(() => {
  stop();
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("connection", () => {
  it("goes offline at once when a request gets no answer, and back when the server answers", async () => {
    reportUnreachable();
    expect(onlineManager.isOnline()).toBe(false);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("keeps asking every 10 s while the server is off", async () => {
    health.mockImplementation(down);
    reportUnreachable();
    await vi.advanceTimersByTimeAsync(1_000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(health).toHaveBeenCalledTimes(3);
    expect(onlineManager.isOnline()).toBe(false);

    health.mockImplementation(up);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("the phone having a network again is not enough: the server must answer", async () => {
    window.dispatchEvent(new Event("offline"));
    expect(onlineManager.isOnline()).toBe(false);

    health.mockImplementation(down);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(onlineManager.isOnline()).toBe(false);
  });

  it("an unhealthy answer (database down) counts as offline", async () => {
    health.mockResolvedValue(new Response("{}", { status: 503 }));
    await probe();
    expect(onlineManager.isOnline()).toBe(false);
  });
});

import { onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/lib/query";

import { api, unwrap } from "./client";

const net = vi.fn<(r: Request) => Promise<Response>>();
beforeEach(() => vi.stubGlobal("fetch", net.mockReset()));
afterEach(() => {
  vi.unstubAllGlobals();
  onlineManager.setOnline(true);
});

const read = () => unwrap(api.GET("/api/meta"));

describe("requests notice when the server is unreachable", () => {
  it("no answer: offline", async () => {
    net.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(read()).rejects.toMatchObject({ status: 0 });
    expect(onlineManager.isOnline()).toBe(false);
  });

  it("a proxy answering 502 for it: offline", async () => {
    net.mockResolvedValue(new Response("bad gateway", { status: 502 }));
    await expect(read()).rejects.toMatchObject({ status: 502 });
    expect(onlineManager.isOnline()).toBe(false);
  });

  it("a normal error answer: still online", async () => {
    net.mockResolvedValue(new Response("{}", { status: 404 }));
    await expect(read()).rejects.toMatchObject({ status: 404 });
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("a request the app cancelled itself: still online", async () => {
    const stop = new AbortController();
    net.mockImplementation(async () => {
      stop.abort();
      throw new DOMException("aborted", "AbortError");
    });
    await expect(
      unwrap(api.GET("/api/meta", { signal: stop.signal })),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(onlineManager.isOnline()).toBe(true);
  });
});

it("a write made offline answers at once instead of waiting in memory", async () => {
  onlineManager.setOnline(false);
  const client: QueryClient = makeQueryClient();
  const write = client
    .getMutationCache()
    .build(client, { mutationFn: () => Promise.reject(new Error("no")) });
  await expect(write.execute(undefined)).rejects.toThrow("no");
});

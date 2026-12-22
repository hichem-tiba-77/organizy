import { QueryClient, type Query } from "@tanstack/react-query";
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from "@tanstack/react-query-persist-client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (k: string) => disk.get(k),
  set: async (k: string, v: unknown) => void disk.set(k, v),
  del: async (k: string) => void disk.delete(k),
}));

import { CACHE_KEY, clearSavedData, persistOptions } from "./persist";
import { qk } from "./query";

const saved = async (queryClient: QueryClient) => {
  await persistQueryClientSave({ queryClient, ...persistOptions });
  await vi.waitFor(() => expect(disk.has(CACHE_KEY)).toBe(true));
};

beforeEach(() => {
  disk.clear();
  vi.useRealTimers();
});

describe("saved query cache", () => {
  it("a new app start shows what the last one loaded", async () => {
    const before = new QueryClient();
    before.setQueryData(qk.ideasAll, [{ id: "i1", text: "Try a podcast" }]);
    await saved(before);

    const after = new QueryClient();
    await persistQueryClientRestore({ queryClient: after, ...persistOptions });
    expect(after.getQueryData(qk.ideasAll)).toEqual([
      { id: "i1", text: "Try a podcast" },
    ]);
  });

  it("leaves out searches and other short-lived answers", async () => {
    const client = new QueryClient();
    client.setQueryData(qk.search("rania"), { people: [] });
    client.setQueryData(qk.meta, { today: "2026-12-10" });
    await saved(client);
    expect(String(disk.get(CACHE_KEY))).toContain("2026-12-10");
    expect(String(disk.get(CACHE_KEY))).not.toContain("rania");
  });

  it("drops data saved with other API types", async () => {
    const before = new QueryClient();
    before.setQueryData(qk.ideasAll, []);
    await saved(before);

    const after = new QueryClient();
    await persistQueryClientRestore({
      queryClient: after,
      ...persistOptions,
      buster: "another-shape",
    });
    expect(after.getQueryData(qk.ideasAll)).toBeUndefined();
    expect(disk.has(CACHE_KEY)).toBe(false);
  });

  it("logout deletes it from the device and from memory", async () => {
    const client = new QueryClient();
    client.setQueryData(qk.peopleAll, [{ full_name: "Rania Example" }]);
    await saved(client);
    await clearSavedData(client);
    expect(disk.has(CACHE_KEY)).toBe(false);
    expect(client.getQueryCache().getAll() as Query[]).toEqual([]);
  });

  it("a save already on its way can't bring the data back after logout", async () => {
    const client = new QueryClient();
    client.setQueryData(qk.peopleAll, [{ full_name: "Rania Example" }]);
    void persistQueryClientSave({ queryClient: client, ...persistOptions });
    await clearSavedData(client);
    await new Promise((r) => setTimeout(r, 1_200)); // past the throttle
    expect(disk.has(CACHE_KEY)).toBe(false);
  });
});

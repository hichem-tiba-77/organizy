// Offline reading: the query cache is saved to IndexedDB and restored when the
// app opens, so the last data shows without a network. It holds personal data,
// so logout deletes it (clearSavedData).
import { clearDrafts } from "@/lib/drafts";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  defaultShouldDehydrateQuery,
  dehydrate,
  type Query,
  type QueryClient,
} from "@tanstack/react-query";
import type { PersistQueryClientProviderProps } from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";

export const CACHE_KEY = "organizy:query-cache";
export const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** While logging out, no write may land after the delete (see clearSavedData). */
let blockedUntil = 0;

/** Private mode or a full disk: the app must still work, just not offline. */
async function quietly<T>(work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await work();
  } catch {
    return undefined;
  }
}

const storage = {
  getItem: (key: string) => quietly(() => get<string>(key)),
  setItem: async (key: string, value: string) => {
    if (Date.now() >= blockedUntil) await quietly(() => set(key, value));
  },
  removeItem: (key: string) => quietly(() => del(key)),
};

const persister = createAsyncStoragePersister({
  key: CACHE_KEY,
  throttleTime: 1_000,
  storage,
});

/** Short-lived answers that mean nothing later. */
const SKIP = new Set<unknown>([
  "search",
  "space-delete-preview",
  "agenda-plan",
]);

export const shouldSave = (query: Query) =>
  defaultShouldDehydrateQuery(query) && !SKIP.has(query.queryKey[0]);

export const persistOptions: PersistQueryClientProviderProps["persistOptions"] =
  {
    persister,
    maxAge: KEEP_MS,
    // Changes with the API types (next.config.ts): data saved in an older
    // shape is dropped instead of crashing a screen that expects the new one.
    buster: process.env.NEXT_PUBLIC_API_SHAPE ?? "dev",
    dehydrateOptions: {
      shouldDehydrateQuery: shouldSave,
      shouldDehydrateMutation: () => false,
    },
  };

/**
 * Save right now instead of within a second. For a change made offline: the
 * next tap may load the page again, which starts from the saved copy.
 */
export async function saveNow(queryClient: QueryClient) {
  await storage.setItem(
    CACHE_KEY,
    JSON.stringify({
      buster: persistOptions.buster,
      timestamp: Date.now(),
      clientState: dehydrate(queryClient, persistOptions.dehydrateOptions),
    }),
  );
}

/** Logout: nothing personal stays on the device. */
export async function clearSavedData(queryClient: QueryClient) {
  clearDrafts();
  // Emptying the cache triggers saves of what is left of it, up to a second
  // later (throttleTime): drop those.
  blockedUntil = Date.now() + 2_000;
  queryClient.clear();
  await persister.removeClient();
}

/**
 * How old is this screen? When its OLDEST part arrived (ms), 0 when it has no
 * data. Other screens don't count: they may be newer than this one.
 */
export function screenDataFrom(queryClient: QueryClient): number {
  const times = queryClient
    .getQueryCache()
    .getAll()
    .filter((q) => q.isActive() && q.state.dataUpdatedAt > 0)
    .map((q) => q.state.dataUpdatedAt);
  return times.length ? Math.min(...times) : 0;
}

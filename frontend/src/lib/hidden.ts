// Decision 27: a deleted task or event waits ~5 s for Undo before the DELETE
// is sent. Meanwhile it is hidden from every cached view (dashboard, agenda,
// boards, person pages, search) by id, including when a view refetches.
// Counts (Focus cards, space summaries) keep the server's numbers until the
// delete is sent and the views refetch.
import type { Query, QueryClient } from "@tanstack/react-query";

const hiddenIds = new Set<string>();
/**
 * For each hidden id, the queries it was pruned from (refetched on unhide), with
 * the data before and after: offline there is no refetch to bring it back.
 */
const touched = new Map<
  string,
  Map<string, { before: unknown; after: unknown }>
>();

function idOf(item: unknown): { id?: unknown; task_id?: unknown } | null {
  return item && typeof item === "object" ? (item as never) : null;
}

function hit(item: unknown, ids: ReadonlySet<string>): boolean {
  const o = idOf(item);
  return (
    !!o &&
    ((typeof o.id === "string" && ids.has(o.id)) ||
      (typeof o.task_id === "string" && ids.has(o.task_id)))
  );
}

/**
 * Drop every list item whose `id` or `task_id` is hidden, at any depth.
 * A hidden item's own detail (not in a list) is left whole. Returns the very
 * same value when nothing changed (no re-render, and no loop in the cache
 * subscriber below).
 */
export function pruneHidden<T>(value: T, ids: ReadonlySet<string>): T {
  if (ids.size === 0 || !value || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    let out: unknown[] | null = null;
    value.forEach((item, i) => {
      const next = hit(item, ids) ? undefined : pruneHidden(item, ids);
      if (next !== item && !out) out = value.slice(0, i);
      if (out && !hit(item, ids)) out.push(next);
    });
    return (out ?? value) as T;
  }
  const own = idOf(value)?.id;
  if (typeof own === "string" && ids.has(own)) return value;
  let copy: Record<string, unknown> | null = null;
  for (const [k, v] of Object.entries(value)) {
    const next = pruneHidden(v, ids);
    if (next !== v) {
      copy ??= { ...(value as Record<string, unknown>) };
      copy[k] = next;
    }
  }
  return (copy ?? value) as T;
}

function prune(queryClient: QueryClient, query: Query) {
  const data = query.state.data;
  const next = pruneHidden(data, hiddenIds);
  if (next === data) return;
  queryClient.setQueryData(query.queryKey, next);
  const after = query.state.data;
  for (const id of hiddenIds) {
    if (!touched.has(id)) touched.set(id, new Map());
    touched.get(id)!.set(query.queryHash, { before: data, after });
  }
}

/** Hide an item everywhere now (its delete is waiting). */
export function hideId(queryClient: QueryClient, id: string) {
  hiddenIds.add(id);
  for (const query of queryClient.getQueryCache().getAll())
    prune(queryClient, query);
}

/**
 * Stop hiding: refetch every view it left. `undo` (it was not deleted after all)
 * also puts it back at once where nothing else changed since.
 */
export function unhideId(queryClient: QueryClient, id: string, undo = false) {
  hiddenIds.delete(id);
  const cache = queryClient.getQueryCache();
  for (const [hash, { before, after }] of touched.get(id) ?? []) {
    const query = cache.get(hash);
    if (query && undo && query.state.data === after)
      queryClient.setQueryData(query.queryKey, before);
    if (query)
      void queryClient.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
      });
  }
  touched.delete(id);
}

/**
 * Data that arrives while an item is hidden is pruned too. Only fetch results
 * and setQueryData ("success") are watched: nothing here hydrates or resets.
 */
export function installHiding(queryClient: QueryClient) {
  return queryClient.getQueryCache().subscribe((event) => {
    if (hiddenIds.size === 0 || event.type !== "updated") return;
    if (event.action.type !== "success") return;
    prune(queryClient, event.query);
  });
}

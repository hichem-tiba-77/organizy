// A space or department made or brought back offline (decision 41): shown until
// the sync brings the server's own version.
import type { QueryClient } from "@tanstack/react-query";

import type { Dashboard, Space } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

type S = components["schemas"];

export function localSpace(id: string, body: S["SpaceCreate"]): Space {
  const now = new Date().toISOString();
  return {
    id,
    name: body.name,
    color: body.color,
    icon: body.icon,
    position: Number.MAX_SAFE_INTEGER,
    archived_at: null,
    created_at: now,
    updated_at: now,
    departments: [],
  };
}

/** Every list emptied and every count at zero. */
const emptied = <T extends object>(o: T): T =>
  Object.fromEntries(
    Object.entries(o).map(([k, v]) => [
      k,
      Array.isArray(v) ? [] : typeof v === "number" ? 0 : v,
    ]),
  ) as T;

/** Its page, empty and ready to be filled, and the lists of spaces. */
export function showNewSpace(queryClient: QueryClient, space: Space) {
  const { id } = space;
  queryClient.setQueryData(qk.space(id), space);
  queryClient.setQueriesData<Space[]>(
    { queryKey: qk.spacesAll },
    (list) => list && [...list.filter((s) => s.id !== id), space],
  );
  // What the page asks for (space-view.tsx): known to be empty.
  queryClient.setQueryData(qk.tasks({ space_id: id }), []);
  queryClient.setQueryData(qk.ideas({ space_id: id, status: "open" }), []);
  queryClient.setQueryData(qk.people({ space_id: id }), []);
  const all = queryClient.getQueryData<Dashboard>(qk.dashboard(null));
  if (all)
    queryClient.setQueryData<Dashboard>(qk.dashboard(id), {
      ...emptied(all),
      focus: emptied(all.focus),
      today_preview: emptied(all.today_preview),
    });
}

/** Unarchived: back in the lists that only hold active spaces. */
export function showActiveSpace(queryClient: QueryClient, id: string) {
  const space =
    queryClient
      .getQueryData<Space[]>(qk.spaces(true))
      ?.find((s) => s.id === id) ??
    queryClient.getQueryData<Space>(qk.space(id));
  if (!space) return;
  queryClient.setQueryData<Space[]>(qk.spaces(false), (list) =>
    !list || list.some((s) => s.id === id)
      ? list
      : [...list, space].sort((a, b) => a.position - b.position),
  );
}

/**
 * Names are unique, ignoring case (services/spaces.py). Said here too: refused
 * only at the sync, a new space would take the tasks added to it along.
 */
export const nameTaken = (
  rows: { id: string; name: string }[] | undefined,
  name: string,
  self?: string,
) =>
  !!rows?.some(
    (r) => r.id !== self && r.name.toLowerCase() === name.trim().toLowerCase(),
  );

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api, unwrap, type PersonCard } from "@/lib/api";
import type { operations } from "@/lib/api/schema";
import { qk } from "@/lib/query";

export type PeopleFilters = NonNullable<
  operations["list_people_api_people_get"]["parameters"]["query"]
>;

export function usePeople(filters: PeopleFilters = {}) {
  return useQuery({
    queryKey: qk.people(filters),
    queryFn: () =>
      unwrap(api.GET("/api/people", { params: { query: filters } })),
  });
}

/** id -> person card, for avatars on task cards. */
export function usePeopleMap(): Map<string, PersonCard> {
  const { data } = usePeople();
  return useMemo(() => new Map((data ?? []).map((p) => [p.id, p])), [data]);
}

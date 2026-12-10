import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { api, unwrap, type Space } from "@/lib/api";
import { qk } from "@/lib/query";

export function useSpaces(includeArchived = false) {
  return useQuery({
    queryKey: qk.spaces(includeArchived),
    queryFn: () =>
      unwrap(
        api.GET("/api/spaces", {
          params: { query: { include_archived: includeArchived } },
        }),
      ),
  });
}

/** id -> space lookup for cards that only carry a space_id. */
export function useSpaceMap(): Map<string, Space> {
  const { data } = useSpaces(true);
  return useMemo(() => new Map((data ?? []).map((s) => [s.id, s])), [data]);
}

import { useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import { qk } from "@/lib/query";

/** Server time zone, week start and "today" (never the device clock). */
export function useMeta() {
  return useQuery({
    queryKey: qk.meta,
    queryFn: () => unwrap(api.GET("/api/meta")),
    staleTime: 5 * 60_000,
    // "Today" rolls over at midnight in Algiers: refresh every few minutes.
    refetchInterval: 5 * 60_000,
  });
}

/** The server's today ("YYYY-MM-DD"), or undefined while loading. */
export function useToday(): string | undefined {
  return useMeta().data?.today;
}

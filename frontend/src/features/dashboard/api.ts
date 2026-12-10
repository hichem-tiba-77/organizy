import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import { qk } from "@/lib/query";

/** Home in one request (backend-for-frontend endpoint). */
export function useDashboard(spaceId: string | null) {
  return useQuery({
    queryKey: qk.dashboard(spaceId),
    queryFn: () =>
      unwrap(
        api.GET("/api/dashboard", {
          params: { query: spaceId ? { space_id: spaceId } : {} },
        }),
      ),
    // Switching the space filter keeps the old cards until the new ones arrive.
    placeholderData: keepPreviousData,
  });
}

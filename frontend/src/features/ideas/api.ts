import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import type { operations } from "@/lib/api/schema";
import { qk } from "@/lib/query";

export type IdeaFilters = NonNullable<
  operations["list_ideas_api_ideas_get"]["parameters"]["query"]
>;

export function useIdeas(filters: IdeaFilters = {}) {
  return useQuery({
    queryKey: qk.ideas(filters),
    queryFn: () =>
      unwrap(api.GET("/api/ideas", { params: { query: filters } })),
  });
}

export function useCreateIdea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { text: string; space_id?: string | null }) =>
      unwrap(api.POST("/api/ideas", { body })),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.ideasAll });
      void queryClient.invalidateQueries({ queryKey: qk.spaceAll });
    },
  });
}

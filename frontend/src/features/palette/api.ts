import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { invalidateTaskViews, TASK_WRITE } from "@/features/tasks/api";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

export type SearchHit = components["schemas"]["SearchHit"];
export type SearchOut = components["schemas"]["SearchOut"];

/** Grouped search (tasks, spaces, people, ideas, events); fuzzy on the server. */
export function useSearch(q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: qk.search(query),
    queryFn: () =>
      unwrap(api.GET("/api/search", { params: { query: { q: query } } })),
    enabled: query.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
}

/** Add a step to any task (the palette picks the task as it goes). */
export function useAddStepTo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ taskId, title }: { taskId: string; title: string }) =>
      unwrap(
        api.POST("/api/tasks/{task_id}/steps", {
          params: { path: { task_id: taskId } },
          body: { title },
        }),
      ),
    onSettled: (_d, _e, { taskId }) => {
      void queryClient.invalidateQueries({ queryKey: qk.task(taskId) });
      invalidateTaskViews(queryClient);
    },
  });
}

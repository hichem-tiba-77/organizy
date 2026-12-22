import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { invalidateTaskViews, TASK_WRITE } from "@/features/tasks/api";
import { patchDetail } from "@/features/tasks/logic";
import { cachedStepResult, localStep } from "@/features/tasks/offline";
import { api, unwrap, type StepMutation, type TaskDetail } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { useOnline } from "@/lib/connection";
import { newId } from "@/lib/new-id";
import { qk } from "@/lib/query";

import { searchSaved } from "./saved-search";

export type SearchHit = components["schemas"]["SearchHit"];
export type SearchOut = components["schemas"]["SearchOut"];

/** Hits per group: a few at first, then as many as the server gives. */
export const FEW = 5;
export const MANY = 20;

/** Grouped search (tasks, spaces, people, ideas, events); fuzzy on the server,
 * a simple one over the saved data offline. */
export function useSearch(q: string, limit = FEW) {
  const queryClient = useQueryClient();
  const online = useOnline();
  const query = q.trim();
  // The client is where the saved data is, not part of what is searched.
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  return useQuery({
    queryKey: online
      ? [...qk.search(query), limit]
      : ["search", "saved", query, limit],
    queryFn: () =>
      online
        ? unwrap(
            api.GET("/api/search", { params: { query: { q: query, limit } } }),
          )
        : searchSaved(queryClient, query, limit),
    networkMode: online ? "online" : "always",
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
    mutationFn: ({ taskId, title }: { taskId: string; title: string }) => {
      const id = newId();
      return unwrap<StepMutation | null>(
        api.POST("/api/tasks/{task_id}/steps", {
          params: { path: { task_id: taskId } },
          body: { id, title },
        }),
        () => {
          const step = localStep(id, taskId, { title });
          queryClient.setQueryData<TaskDetail>(qk.task(taskId), (t) =>
            t ? patchDetail(t, { steps: (all) => [...all, step] }) : t,
          );
          return cachedStepResult(queryClient, taskId, step);
        },
      );
    },
    onSettled: (_d, _e, { taskId }) => {
      void queryClient.invalidateQueries({ queryKey: qk.task(taskId) });
      invalidateTaskViews(queryClient);
    },
  });
}

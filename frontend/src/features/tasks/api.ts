import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

type TaskCreate = components["schemas"]["TaskCreate"];

/** Everything that shows tasks: refresh after a task changes. */
export function invalidateTaskViews(queryClient: QueryClient) {
  for (const key of [
    qk.tasksAll,
    qk.dashboard().slice(0, 1),
    qk.agendaAll,
    qk.overviewAll,
    qk.spaceAll,
  ]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TaskCreate) => unwrap(api.POST("/api/tasks", { body })),
    onSuccess: (task) => queryClient.setQueryData(qk.task(task.id), task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

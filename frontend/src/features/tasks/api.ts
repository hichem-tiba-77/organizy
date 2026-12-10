import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

type TaskCreate = components["schemas"]["TaskCreate"];

/** Shared by every task/step write, so refreshes wait for the last one. */
export const TASK_WRITE = ["task-write"] as const;

/**
 * Everything that shows tasks: refresh after a task changes. While another
 * task write is still in flight, skip: its own settle will refresh, and an
 * early refetch would briefly bring back an item that was optimistically removed.
 */
export function invalidateTaskViews(queryClient: QueryClient) {
  if (queryClient.isMutating({ mutationKey: TASK_WRITE }) > 1) return;
  for (const key of [
    qk.tasksAll,
    qk.dashboardAll,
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
    mutationKey: TASK_WRITE,
    mutationFn: (body: TaskCreate) => unwrap(api.POST("/api/tasks", { body })),
    onSuccess: (task) => queryClient.setQueryData(qk.task(task.id), task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Mark a task done (manual done: steps stay as they are, progress shows 100). */
export function useCompleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (taskId: string) =>
      unwrap(
        api.POST("/api/tasks/{task_id}/complete", {
          params: { path: { task_id: taskId } },
        }),
      ),
    onSuccess: (task) => queryClient.setQueryData(qk.task(task.id), task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Reopen a done task (the server picks in_progress or todo). */
export function useReopenTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (taskId: string) =>
      unwrap(
        api.POST("/api/tasks/{task_id}/reopen", {
          params: { path: { task_id: taskId } },
        }),
      ),
    onSuccess: (task) => queryClient.setQueryData(qk.task(task.id), task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Check or uncheck a step. The response carries the task's new progress/status. */
export function useSetStepDone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ stepId, done }: { stepId: string; done: boolean }) =>
      unwrap(
        api.PATCH("/api/steps/{step_id}", {
          params: { path: { step_id: stepId } },
          body: { done },
        }),
      ),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

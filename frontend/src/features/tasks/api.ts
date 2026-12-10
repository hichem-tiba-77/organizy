import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { api, unwrap, type Task } from "@/lib/api";
import type { components, operations } from "@/lib/api/schema";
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

export type TaskFilters = NonNullable<
  operations["list_tasks_api_tasks_get"]["parameters"]["query"]
>;

export function useTasks(filters: TaskFilters) {
  return useQuery({
    queryKey: qk.tasks(filters),
    queryFn: () =>
      unwrap(api.GET("/api/tasks", { params: { query: filters } })),
  });
}

export type BoardDrop = {
  taskId: string;
  fromDepartment: string | null;
  toDepartment: string | null;
  ids: string[];
  /** The full task list as it should look after the drop. */
  optimistic: Task[];
};

/**
 * Drag on the board: optionally move the task to another department, then save
 * the target column's order.
 * - The board updates synchronously at the drop, so the card never snaps back.
 * - Drops share a scope, so they reach the server one after another (a reorder
 *   never overtakes the move it depends on).
 * - On error the board refetches the server's truth instead of restoring a
 *   snapshot, which could wipe a later drop.
 */
export function useBoardDrop(spaceId: string) {
  const queryClient = useQueryClient();
  const key = qk.tasks({ space_id: spaceId });
  const mutation = useMutation({
    mutationKey: TASK_WRITE,
    scope: { id: `board-${spaceId}` },
    mutationFn: async (drop: BoardDrop) => {
      if (drop.fromDepartment !== drop.toDepartment) {
        await unwrap(
          api.POST("/api/tasks/{task_id}/move", {
            params: { path: { task_id: drop.taskId } },
            body: { space_id: spaceId, department_id: drop.toDepartment },
          }),
        );
      }
      return unwrap(
        api.PUT("/api/tasks/order", {
          body: {
            space_id: spaceId,
            department_id: drop.toDepartment,
            ids: drop.ids,
          },
        }),
      );
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: key }),
    onSettled: () => invalidateTaskViews(queryClient),
  });
  return (drop: BoardDrop) => {
    void queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueryData(key, drop.optimistic);
    mutation.mutate(drop);
  };
}

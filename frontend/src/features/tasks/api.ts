import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import {
  api,
  unwrap,
  type RecurrenceIn,
  type Step,
  type StepMutation,
  type Task,
  type TaskDetail,
} from "@/lib/api";
import type { components, operations } from "@/lib/api/schema";
import { deleteLater } from "@/lib/delete-later";
import { newId } from "@/lib/new-id";
import { qk } from "@/lib/query";
import { forgetRecent } from "@/lib/recent";

import {
  mergeStepResult,
  patchDetail,
  revertFields,
  revertSteps,
  type OptimisticPatch,
} from "./logic";
import {
  cachedStepResult,
  cachedTask,
  localStep,
  localTask,
  reopenedStatus,
  showNewTask,
  showStepDone,
  showTaskFields,
  showTaskMoved,
  showTaskRepeats,
  showTaskStatus,
} from "./offline";

type TaskCreate = components["schemas"]["TaskCreate"];
type TaskUpdate = components["schemas"]["TaskUpdate"];
type StepUpdate = components["schemas"]["StepUpdate"];
type StepCreate = components["schemas"]["StepCreate"];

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
    qk.taskAll,
    qk.tasksAll,
    qk.dashboardAll,
    qk.agendaAll,
    qk.overviewAll,
    qk.spaceAll,
  ]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

// --- Optimistic cache helpers ------------------------------------------------

/**
 * What one write changed, for ITS task only: the values its fields and steps
 * had before, and what it set. Rolling back reverts only what still holds this
 * write's own values, so it never undoes another write (in flight or saved).
 * "What it set" is read back from the cache: TanStack's structural sharing
 * stores copies, and the rollback compares by identity.
 */
type Change<T> = { before: T; after: T };
type Snapshot = {
  id: string;
  detail?: Change<Partial<Task>> & { steps: Change<Step[]> };
  rows: (Change<Partial<Task>> & { key: readonly unknown[] })[];
};

const pick = (t: Task, keys: (keyof Task)[]): Partial<Task> =>
  Object.fromEntries(keys.map((k) => [k, t[k]]));

/**
 * Apply `patch` to task `id` in its detail and in every task list (the board),
 * after cancelling their fetches. Returns what to restore on error.
 */
async function optimistic(
  queryClient: QueryClient,
  id: string,
  patch: OptimisticPatch,
): Promise<Snapshot> {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: qk.task(id) }),
    queryClient.cancelQueries({ queryKey: qk.tasksAll }),
  ]);
  const keys = Object.keys(patch.fields ?? {}) as (keyof Task)[];
  const row = (list?: Task[]) => list?.find((t) => t.id === id);
  const lists = queryClient.getQueriesData<Task[]>({ queryKey: qk.tasksAll });
  const before = queryClient.getQueryData<TaskDetail>(qk.task(id));

  if (before) queryClient.setQueryData(qk.task(id), patchDetail(before, patch));
  if (patch.fields) {
    queryClient.setQueriesData<Task[]>({ queryKey: qk.tasksAll }, (list) =>
      list?.map((t) => (t.id === id ? { ...t, ...patch.fields } : t)),
    );
  }

  const after = queryClient.getQueryData<TaskDetail>(qk.task(id));
  return {
    id,
    detail:
      before && after
        ? {
            before: pick(before, keys),
            after: pick(after, keys),
            steps: { before: before.steps, after: after.steps },
          }
        : undefined,
    rows: lists.flatMap(([key, list]) => {
      const was = row(list);
      const now = row(queryClient.getQueryData<Task[]>(key));
      return was && now
        ? [{ key, before: pick(was, keys), after: pick(now, keys) }]
        : [];
    }),
  };
}

/** Roll back a failed write: only its own task, only what is still its own. */
function restore(queryClient: QueryClient, snapshot?: Snapshot) {
  if (!snapshot) return;
  const { id, detail, rows } = snapshot;
  if (detail)
    queryClient.setQueryData<TaskDetail>(qk.task(id), (now) => {
      if (!now) return now;
      const t = revertFields<TaskDetail>(now, detail.before, detail.after);
      const { before, after } = detail.steps;
      if (before === after) return t;
      const steps = revertSteps(now.steps, before, after);
      return {
        ...t,
        steps,
        steps_total: steps.length,
        steps_done: steps.filter((s) => s.done).length,
      };
    });
  for (const { key, before, after } of rows)
    queryClient.setQueryData<Task[]>(key, (list) =>
      list?.map((t) => (t.id === id ? revertFields(t, before, after) : t)),
    );
}

/** Only the last write in flight may overwrite the cache with its answer. */
const isLastWrite = (queryClient: QueryClient) =>
  queryClient.isMutating({ mutationKey: TASK_WRITE }) <= 1;

/** A task answer from the server: into the detail and every list. */
function storeTask(queryClient: QueryClient, task?: Task | TaskDetail) {
  if (!task || !isLastWrite(queryClient)) return;
  if ("steps" in task) queryClient.setQueryData(qk.task(task.id), task);
  else
    queryClient.setQueryData<TaskDetail>(qk.task(task.id), (t) =>
      t ? { ...t, ...task } : t,
    );
  queryClient.setQueriesData<Task[]>({ queryKey: qk.tasksAll }, (list) =>
    list?.map((t) => (t.id === task.id ? { ...t, ...task } : t)),
  );
}

/** A step answer: the step and the task's new progress/status, everywhere. */
function storeStepResult(queryClient: QueryClient, res: StepMutation | null) {
  if (!res || !isLastWrite(queryClient)) return;
  queryClient.setQueryData<TaskDetail>(qk.task(res.task.id), (t) =>
    t ? mergeStepResult(t, res) : t,
  );
  queryClient.setQueriesData<Task[]>({ queryKey: qk.tasksAll }, (list) =>
    list?.map((t) => (t.id === res.task.id ? { ...t, ...res.task } : t)),
  );
}

/** The step as cached, in its task: the stand-in answer for a queued edit. */
function cachedStep(queryClient: QueryClient, stepId: string) {
  const task = queryClient
    .getQueriesData<TaskDetail>({ queryKey: qk.taskAll })
    .map(([, t]) => t)
    .find((t) => t?.steps.some((s) => s.id === stepId));
  const step = task?.steps.find((s) => s.id === stepId);
  return task && step ? cachedStepResult(queryClient, task.id, step) : null;
}

// --- Queries -----------------------------------------------------------------

export function useTask(id: string | null) {
  return useQuery({
    queryKey: qk.task(id ?? "none"),
    queryFn: () =>
      unwrap(
        api.GET("/api/tasks/{task_id}", {
          params: { path: { task_id: id! } },
        }),
      ),
    enabled: !!id,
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

// --- Task writes -------------------------------------------------------------

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: async ({
      person_ids,
      ...body
    }: TaskCreate & { person_ids?: string[] }) => {
      const id = newId();
      const task = await unwrap(
        api.POST("/api/tasks", { body: { ...body, id } }),
        () => {
          const local = localTask(id, body, person_ids);
          showNewTask(queryClient, local);
          return local;
        },
      );
      if (!person_ids?.length) return task;
      // The task exists now: a failed link must not look like a failed add
      // (a retry would create it twice).
      try {
        return await unwrap(
          api.PUT("/api/tasks/{task_id}/people", {
            params: { path: { task_id: task.id } },
            body: { person_ids },
          }),
          () => ({ ...task, person_ids }),
        );
      } catch {
        toast.error("Task added, but the people couldn't be linked");
        return task;
      }
    },
    onSuccess: (task) => queryClient.setQueryData(qk.task(task.id), task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Edit fields (title, notes, due, priority, status, waiting). Never progress. */
export function useUpdateTask(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (body: TaskUpdate) =>
      unwrap(
        api.PATCH("/api/tasks/{task_id}", {
          params: { path: { task_id: id } },
          body,
        }),
        () => {
          if (body.status) showTaskStatus(queryClient, id, body.status);
          showTaskFields(queryClient, id);
          return cachedTask(queryClient, id) as TaskDetail;
        },
      ),
    onMutate: async (body) => {
      const fields = Object.fromEntries(
        Object.entries(body).filter(([, v]) => v !== undefined),
      ) as Partial<Task>;
      // Leaving "waiting" clears its fields on the server too (decision 7).
      if (body.status && body.status !== "waiting") {
        Object.assign(fields, {
          waiting_on_person_id: null,
          waiting_on_text: null,
          nudge_on: null,
        });
      }
      return { snapshot: await optimistic(queryClient, id, { fields }) };
    },
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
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
        () => {
          showTaskStatus(queryClient, taskId, "done");
          return cachedTask(queryClient, taskId) as TaskDetail;
        },
      ),
    onMutate: async (taskId) => ({
      snapshot: await optimistic(queryClient, taskId, {
        fields: { status: "done" },
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/**
 * Reopen a done task. Not optimistic on purpose: the server picks in_progress
 * or todo (decision 8), and guessing would copy that rule into the client.
 */
export function useReopenTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (taskId: string) =>
      unwrap(
        api.POST("/api/tasks/{task_id}/reopen", {
          params: { path: { task_id: taskId } },
        }),
        () => {
          const task = cachedTask(queryClient, taskId);
          showTaskStatus(queryClient, taskId, reopenedStatus(task));
          return cachedTask(queryClient, taskId) as TaskDetail;
        },
      ),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/**
 * Delete with Undo (decision 27): the task leaves every view now and the
 * DELETE is sent after the toast's Undo window.
 */
export function useDeleteTask() {
  const queryClient = useQueryClient();
  return (task: { id: string }) =>
    deleteLater({
      queryClient,
      id: task.id,
      what: "task",
      send: () =>
        unwrap(
          api.DELETE("/api/tasks/{task_id}", {
            params: { path: { task_id: task.id } },
            keepalive: true,
          }),
        ),
      // Another task write in flight refreshes the views when it settles.
      refresh: () => {
        if (!queryClient.isMutating({ mutationKey: TASK_WRITE }))
          invalidateTaskViews(queryClient);
      },
      onHide: () => forgetRecent("task", task.id),
      onSent: () => queryClient.removeQueries({ queryKey: qk.task(task.id) }),
    });
}

export type MoveTarget = { spaceId: string; departmentId: string | null };

/** Move to another department or space (a new space starts in the chosen or no department). */
export function useMoveTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ taskId, to }: { taskId: string; to: MoveTarget }) =>
      unwrap(
        api.POST("/api/tasks/{task_id}/move", {
          params: { path: { task_id: taskId } },
          body: { space_id: to.spaceId, department_id: to.departmentId },
        }),
        () => {
          showTaskMoved(queryClient, taskId);
          return cachedTask(queryClient, taskId) as TaskDetail;
        },
      ),
    onMutate: async ({ taskId, to }) => ({
      snapshot: await optimistic(queryClient, taskId, {
        fields: { space_id: to.spaceId, department_id: to.departmentId },
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Replace the linked people. */
export function useSetTaskPeople(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (personIds: string[]) =>
      unwrap(
        api.PUT("/api/tasks/{task_id}/people", {
          params: { path: { task_id: id } },
          body: { person_ids: personIds },
        }),
        () => cachedTask(queryClient, id) as TaskDetail,
      ),
    onMutate: async (personIds) => ({
      snapshot: await optimistic(queryClient, id, {
        fields: { person_ids: personIds },
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Make the task recurring, or change its rule (the server drops the due date). */
export function useSetRecurrence(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (rule: RecurrenceIn) =>
      unwrap(
        api.PUT("/api/tasks/{task_id}/recurrence", {
          params: { path: { task_id: id } },
          body: rule,
        }),
        () => {
          showTaskRepeats(queryClient, id);
          return cachedTask(queryClient, id) as TaskDetail;
        },
      ),
    onMutate: async (rule) => ({
      snapshot: await optimistic(queryClient, id, {
        fields: {
          is_recurring: true,
          due_date: null,
          recurrence: {
            frequency: rule.frequency,
            weekdays: rule.weekdays ?? [],
            month_day: rule.month_day ?? null,
            start_date: rule.start_date ?? null,
            end_date: rule.end_date ?? null,
          },
        },
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Turn a recurring template back into a one-off task. */
export function useClearRecurrence(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: () =>
      unwrap(
        api.DELETE("/api/tasks/{task_id}/recurrence", {
          params: { path: { task_id: id } },
        }),
        () => cachedTask(queryClient, id) as TaskDetail,
      ),
    onMutate: async () => ({
      snapshot: await optimistic(queryClient, id, {
        fields: { is_recurring: false, recurrence: null },
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

// --- Steps -------------------------------------------------------------------

/** Check or uncheck a step. The response carries the task's new progress/status. */
export function useSetStepDone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ stepId, done }: StepDoneVars) =>
      unwrap<StepMutation | null>(
        api.PATCH("/api/steps/{step_id}", {
          params: { path: { step_id: stepId } },
          body: { done },
        }),
        () => {
          showStepDone(queryClient, stepId, done);
          return cachedStep(queryClient, stepId);
        },
      ),
    onMutate: async ({ stepId, done, taskId }) => {
      if (!taskId) return {};
      return {
        snapshot: await optimistic(queryClient, taskId, {
          steps: (steps) =>
            steps.map((s) => (s.id === stepId ? { ...s, done } : s)),
        }),
      };
    },
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (res) => storeStepResult(queryClient, res),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** `taskId` lets the open panel flip the checkbox before the answer arrives. */
type StepDoneVars = { stepId: string; done: boolean; taskId?: string };

/** Edit a step's title, weight or due date. */
export function useUpdateStep(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ stepId, body }: { stepId: string; body: StepUpdate }) =>
      unwrap<StepMutation | null>(
        api.PATCH("/api/steps/{step_id}", {
          params: { path: { step_id: stepId } },
          body,
        }),
        () => cachedStep(queryClient, stepId),
      ),
    onMutate: async ({ stepId, body }) => {
      const change = Object.fromEntries(
        Object.entries(body).filter(([, v]) => v !== undefined),
      ) as Partial<Step>;
      return {
        snapshot: await optimistic(queryClient, taskId, {
          steps: (steps) =>
            steps.map((s) => (s.id === stepId ? { ...s, ...change } : s)),
        }),
      };
    },
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (res) => storeStepResult(queryClient, res),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

let tempIds = 0;
/** Placeholder ids for steps the server hasn't answered for yet. */
export const isTempId = (id: string) => id.startsWith("tmp-");

/** Add a step at the end. It shows at once; its controls wake up when saved. */
export function useAddStep(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (body: StepCreate) => {
      const id = newId();
      return unwrap<StepMutation | null>(
        api.POST("/api/tasks/{task_id}/steps", {
          params: { path: { task_id: taskId } },
          body: { ...body, id },
        }),
        () =>
          cachedStepResult(queryClient, taskId, localStep(id, taskId, body)),
      );
    },
    onMutate: async (body) => {
      const temp: Step = {
        id: `tmp-${++tempIds}`,
        task_id: taskId,
        title: body.title,
        weight: body.weight ?? 1,
        done_at: null,
        due_date: body.due_date ?? null,
        done: body.done ?? false,
        position: Number.MAX_SAFE_INTEGER,
      };
      return {
        snapshot: await optimistic(queryClient, taskId, {
          steps: (steps) => [...steps, temp],
        }),
        tempId: temp.id,
      };
    },
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (res, _v, ctx) => {
      if (!res) return;
      // Swap the placeholder for the real step (other adds may still be in flight).
      queryClient.setQueryData<TaskDetail>(qk.task(taskId), (t) =>
        t
          ? {
              ...t,
              steps: t.steps.map((s) => (s.id === ctx?.tempId ? res.step : s)),
            }
          : t,
      );
      storeStepResult(queryClient, res);
    },
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Delete a step (Undo re-creates it). The answer is the task with its new progress. */
export function useDeleteStep(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (stepId: string) =>
      unwrap(
        api.DELETE("/api/steps/{step_id}", {
          params: { path: { step_id: stepId } },
        }),
        () => cachedTask(queryClient, taskId) as TaskDetail,
      ),
    onMutate: async (stepId) => ({
      snapshot: await optimistic(queryClient, taskId, {
        steps: (steps) => steps.filter((s) => s.id !== stepId),
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Save the step order. Requests share a scope, so the last drop wins. */
export function useReorderSteps(taskId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    scope: { id: `steps-${taskId}` },
    mutationFn: (ids: string[]) =>
      unwrap(
        api.PUT("/api/tasks/{task_id}/steps/order", {
          params: { path: { task_id: taskId } },
          body: { ids },
        }),
        () => cachedTask(queryClient, taskId) as TaskDetail,
      ),
    onMutate: async (ids) => ({
      snapshot: await optimistic(queryClient, taskId, {
        steps: (steps) => {
          const byId = new Map(steps.map((s) => [s.id, s]));
          return ids.flatMap((id, position) => {
            const s = byId.get(id);
            return s ? [{ ...s, position }] : [];
          });
        },
      }),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (task) => storeTask(queryClient, task),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

// --- Board -------------------------------------------------------------------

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

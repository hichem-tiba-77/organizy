import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { invalidateTaskViews, TASK_WRITE } from "@/features/tasks/api";
import { api, unwrap, type Agenda } from "@/lib/api";
import { qk } from "@/lib/query";

import {
  placeBack,
  withPinDone,
  withPinOrder,
  withRoutineDone,
  withoutPin,
} from "./logic";

// Every agenda write shares TASK_WRITE: checking a pin or an occurrence changes
// tasks too, and invalidateTaskViews (which refreshes the agenda, the overview
// chips and Home) then runs once, after the last write in flight.

export function useAgenda(date: string | undefined) {
  return useQuery({
    queryKey: qk.agenda(date ?? "none"),
    queryFn: () =>
      unwrap(api.GET("/api/agenda", { params: { query: { date: date! } } })),
    enabled: !!date,
    // Switching days keeps the old list until the new one arrives (no flash).
    placeholderData: keepPreviousData,
  });
}

/** Counts per day for the date chips (pins done / total, events, routine). */
export function useAgendaOverview(start: string | undefined, days = 7) {
  return useQuery({
    queryKey: [...qk.overview(start ?? "none"), days],
    queryFn: () =>
      unwrap(
        api.GET("/api/agenda/overview", {
          params: { query: { start: start!, days } },
        }),
      ),
    enabled: !!start,
  });
}

/**
 * Open tasks worth pinning to `date`, grouped (decision 37). Its own key, out
 * of the task-write refreshes: while the Plan sheet is open its list stays put
 * (pinned rows show "Pinned"), and it loads fresh each time the sheet opens.
 */
export function usePlan(date: string, enabled: boolean) {
  return useQuery({
    queryKey: ["agenda-plan", date],
    queryFn: () =>
      unwrap(api.GET("/api/agenda/plan", { params: { query: { date } } })),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

type Snapshot = [readonly unknown[], unknown][];

async function patchAgenda(
  queryClient: QueryClient,
  date: string,
  patch: (a: Agenda) => Agenda,
): Promise<Snapshot> {
  const key = qk.agenda(date);
  await queryClient.cancelQueries({ queryKey: key });
  const snapshot: Snapshot = [[key, queryClient.getQueryData(key)]];
  queryClient.setQueryData<Agenda>(key, (a) => (a ? patch(a) : a));
  return snapshot;
}

/** Roll back, unless other writes are in flight (their refetch will fix it). */
function restore(queryClient: QueryClient, snapshot?: Snapshot) {
  if (queryClient.isMutating({ mutationKey: TASK_WRITE }) > 1) return;
  for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data);
}

/** Check a pin: checks its step (progress, maybe auto-done) or completes/reopens its task. */
export function useSetPinDone(date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ pinId, done }: { pinId: string; done: boolean }) =>
      unwrap(
        api.PATCH("/api/pins/{pin_id}", {
          params: { path: { pin_id: pinId } },
          body: { done },
        }),
      ),
    onMutate: async ({ pinId, done }) => ({
      snapshot: await patchAgenda(queryClient, date, (a) =>
        withPinDone(a, pinId, done),
      ),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Check one day's occurrence of a recurring task (each day is independent). */
export function useSetOccurrence(date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: ({ taskId, done }: { taskId: string; done: boolean }) =>
      unwrap(
        api.PUT("/api/tasks/{task_id}/occurrences/{on}", {
          params: { path: { task_id: taskId, on: date } },
          body: { done },
        }),
      ),
    onMutate: async ({ taskId, done }) => ({
      snapshot: await patchAgenda(queryClient, date, (a) =>
        withRoutineDone(a, taskId, done),
      ),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/**
 * Save a day's pin order. The day is part of each call (an Undo may land after
 * the page switched days). One scope, so orders are saved in turn.
 */
export function useReorderPins() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    scope: { id: "pin-order" },
    mutationFn: ({ date, ids }: { date: string; ids: string[] }) =>
      unwrap(api.PUT("/api/pins/order", { body: { date, ids } })),
    onMutate: async ({ date, ids }) => ({
      snapshot: await patchAgenda(queryClient, date, (a) =>
        withPinOrder(a, ids),
      ),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Move one pin from one day to another (it leaves `from`'s list at once). */
export function useMovePin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    // 409 (already pinned that day) is explained by the caller.
    meta: { silent: true },
    mutationFn: ({ pinId, to }: { pinId: string; from: string; to: string }) =>
      unwrap(
        api.PATCH("/api/pins/{pin_id}", {
          params: { path: { pin_id: pinId } },
          body: { date: to },
        }),
      ),
    onMutate: async ({ pinId, from }) => ({
      snapshot: await patchAgenda(queryClient, from, (a) =>
        withoutPin(a, pinId),
      ),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (pin) =>
      queryClient.setQueryData<Agenda>(qk.agenda(pin.date), (a) =>
        a && !a.pins.some((p) => p.id === pin.id)
          ? { ...a, pins: [...a.pins, pin] }
          : a,
      ),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/**
 * Undo helper: put a pin back at its old place on `day`. Reads the day fresh
 * from the server, so the order never names a pin that is gone.
 */
export function useRestorePinPlace() {
  const reorder = useReorderPins();
  return async (
    day: string,
    oldOrder: string[],
    oldId: string,
    newId: string,
  ) => {
    const fresh = await unwrap(
      api.GET("/api/agenda", { params: { query: { date: day } } }),
    );
    const ids = placeBack(
      fresh.pins.map((p) => p.id),
      oldOrder,
      oldId,
      newId,
    );
    await reorder.mutateAsync({ date: day, ids });
  };
}

/**
 * Undo helper: give `day` back its old pin order (pins that are new go last).
 * Reads the day fresh, so the order never names a pin that is gone.
 */
export function useRestoreDayOrder() {
  const reorder = useReorderPins();
  return async (day: string, oldOrder: string[]) => {
    const fresh = await unwrap(
      api.GET("/api/agenda", { params: { query: { date: day } } }),
    );
    const now = fresh.pins.map((p) => p.id);
    const ids = [
      ...oldOrder.filter((id) => now.includes(id)),
      ...now.filter((id) => !oldOrder.includes(id)),
    ];
    await reorder.mutateAsync({ date: day, ids });
  };
}

/**
 * Pin a task or a step to a day. 409 = already pinned that day: the caller
 * explains it, so the global error toast stays quiet.
 * On the viewed day, a pinned suggestion leaves the "Due today" tray at once.
 */
export function useCreatePin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (body: {
      date: string;
      task_id?: string | null;
      step_id?: string | null;
    }) => unwrap(api.POST("/api/pins", { body })),
    meta: { silent: true },
    onMutate: async (body) => {
      if (!body.task_id) return {};
      return {
        snapshot: await patchAgenda(queryClient, body.date, (a) => ({
          ...a,
          suggestions: a.suggestions.filter((t) => t.id !== body.task_id),
        })),
      };
    },
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSuccess: (pin) =>
      queryClient.setQueryData<Agenda>(qk.agenda(pin.date), (a) =>
        a && !a.pins.some((p) => p.id === pin.id)
          ? { ...a, pins: [...a.pins, pin] }
          : a,
      ),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/** Unpin (the task or step itself stays). */
export function useDeletePin(date?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (pinId: string) =>
      unwrap(
        api.DELETE("/api/pins/{pin_id}", {
          params: { path: { pin_id: pinId } },
        }),
      ),
    onMutate: async (pinId) =>
      date
        ? {
            snapshot: await patchAgenda(queryClient, date, (a) =>
              withoutPin(a, pinId),
            ),
          }
        : {},
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

/**
 * "Move unfinished to tomorrow": the day's unfinished pins go to the next day.
 * Recurring occurrences never move (a missed one stays missed).
 */
export function useCarryOver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: TASK_WRITE,
    mutationFn: (fromDate: string) =>
      unwrap(
        api.POST("/api/pins/carry-over", { body: { from_date: fromDate } }),
      ),
    onMutate: async (fromDate) => ({
      snapshot: await patchAgenda(queryClient, fromDate, (a) => ({
        ...a,
        pins: a.pins.filter((p) => p.done),
      })),
    }),
    onError: (_e, _v, ctx) => restore(queryClient, ctx?.snapshot),
    onSettled: () => invalidateTaskViews(queryClient),
  });
}

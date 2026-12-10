"use client";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  useCompleteTask,
  useReopenTask,
  useSetStepDone,
} from "@/features/tasks/api";
import type { Dashboard, DueItem } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { qk } from "@/lib/query";

/**
 * The dashboard after `item` is checked off (optimistic), focus counts recounted.
 * Completing a task also drops its steps' rows and its Active card; checking a
 * step drops only that step.
 */
export function withoutItem(d: Dashboard, item: DueItem): Dashboard {
  const gone = (x: DueItem) =>
    item.kind === "task"
      ? x.task_id === item.task_id
      : x.kind === "step" && x.step_id === item.step_id;
  const keep = (list: DueItem[]) => list.filter((x) => !gone(x));
  const overdue = keep(d.overdue);
  const dueToday = keep(d.due_today);
  return {
    ...d,
    overdue,
    due_today: dueToday,
    this_week: keep(d.this_week),
    active:
      item.kind === "task"
        ? d.active.filter((t) => t.id !== item.task_id)
        : d.active,
    focus: { ...d.focus, overdue: overdue.length, today: dueToday.length },
  };
}

/** Waiting tasks are not quick-done: completing clears their waiting data for good. */
export const canQuickDone = (item: DueItem) =>
  item.kind === "step" || item.status !== "waiting";

/**
 * Check a Home item off: it leaves the list at once (optimistic), the server
 * call follows, and the toast offers Undo. On failure the list is restored.
 * mutateAsync resolves once per call, so two quick checks each get their toast
 * and rollback.
 */
export function useQuickDone(spaceId: string | null) {
  const queryClient = useQueryClient();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const setStep = useSetStepDone();
  const key = qk.dashboard(spaceId);

  return async (item: DueItem) => {
    haptic();
    await queryClient.cancelQueries({ queryKey: key });
    const before = queryClient.getQueryData<Dashboard>(key);
    if (before) queryClient.setQueryData(key, withoutItem(before, item));

    try {
      if (item.kind === "step" && item.step_id) {
        const stepId = item.step_id;
        const res = await setStep.mutateAsync({ stepId, done: true });
        // The check that takes progress to 100 auto-completes the task; unchecking
        // never reopens it (spec), so Undo reopens it explicitly.
        const autoDone = res.task.status === "done" && item.status !== "done";
        toast.success(
          autoDone ? "Step checked · task done 🎉" : "Step checked",
          {
            action: {
              label: "Undo",
              onClick: async () => {
                await setStep.mutateAsync({ stepId, done: false });
                if (autoDone) reopen.mutate(item.task_id);
              },
            },
          },
        );
      } else {
        await complete.mutateAsync(item.task_id);
        toast.success("Done ✓", {
          action: { label: "Undo", onClick: () => reopen.mutate(item.task_id) },
        });
      }
    } catch {
      // The mutation cache already showed an error toast.
      if (before) queryClient.setQueryData(key, before);
    }
  };
}

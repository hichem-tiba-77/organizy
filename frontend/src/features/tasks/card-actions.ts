"use client";

import { toast } from "sonner";

import { useToday } from "@/features/meta/api";
import { useCompleteTask, useReopenTask } from "@/features/tasks/api";
import { useCreatePin, useDeletePin } from "@/features/today/api";
import { ApiError } from "@/lib/api";
import { useOpenPanel } from "@/lib/panel";

/** Pin a task or a step to today, with Undo (task panel, swipe actions). */
export function usePinToday() {
  const today = useToday();
  const pin = useCreatePin();
  const unpin = useDeletePin();
  const pinToday = (target: { task_id: string } | { step_id: string }) => {
    if (!today) return;
    pin.mutate(
      { date: today, ...target },
      {
        onSuccess: (p) =>
          toast.success("Pinned to Today", {
            action: { label: "Undo", onClick: () => unpin.mutate(p.id) },
          }),
        onError: (e) =>
          toast.error(
            e instanceof ApiError && e.status === 409
              ? "Already on Today"
              : e.message,
          ),
      },
    );
  };
  return { pinToday, ready: !!today, pending: pin.isPending };
}

/** Mark a task done from its card (swipe right), with Undo. */
export function useDoneWithUndo() {
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  return (taskId: string) =>
    complete.mutate(taskId, {
      onSuccess: () =>
        toast.success("Done", {
          action: { label: "Undo", onClick: () => reopen.mutate(taskId) },
        }),
    });
}

/** Open the task panel straight on its Move screen. */
export function useOpenMove() {
  const openPanel = useOpenPanel();
  return (taskId: string) => openPanel("task", taskId, { view: "move" });
}

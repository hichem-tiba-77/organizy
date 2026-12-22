"use client";

import { toast } from "sonner";

import { useToday } from "@/features/meta/api";
import { useCompleteTask, useReopenTask } from "@/features/tasks/api";
import { useAgenda, useCreatePin, useDeletePin } from "@/features/today/api";
import { ApiError, type Pin } from "@/lib/api";
import { useOpenPanel } from "@/lib/panel";

/** Pin a task or a step to today, with Undo (task panel, swipe actions). */
export function usePinToday() {
  const today = useToday();
  const pin = useCreatePin();
  // With the date, Undo also drops the pin from Today's list at once.
  const unpin = useDeletePin(today);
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

type PinTarget = { task_id: string } | { step_id: string };

/** The pin of this task (a task pin, not one of its steps) or this step. */
export function pinOf(pins: Pin[] | undefined, target: PinTarget) {
  return pins?.find((p) =>
    "step_id" in target
      ? p.step_id === target.step_id
      : p.step_id === null && p.task_id === target.task_id,
  );
}

/**
 * In the task sheet: is this task or step on Today, and a toggle (pin, or
 * remove with Undo). User test 7: "Pin to today" never showed it was pinned.
 * Reads today's agenda (one shared query), so it is not used on list cards.
 */
export function useTodayPin(target: PinTarget) {
  const today = useToday();
  const agenda = useAgenda(today);
  const { pinToday, ready, pending } = usePinToday();
  const unpin = useDeletePin(today);
  const pin = pinOf(agenda.data?.pins, target);
  const toggle = () => {
    if (!pin) return pinToday(target);
    unpin.mutate(pin.id, {
      onSuccess: () =>
        toast.success("Removed from Today", {
          action: {
            label: "Undo",
            // pinToday shows its own error (409, offline): the create
            // mutation is silent, so a bare mutate would fail unseen.
            onClick: () => pinToday(target),
          },
        }),
    });
  };
  return {
    pinned: !!pin,
    toggle,
    // A failed agenda counts as "not pinned": pinning only needs the date.
    ready: ready && !agenda.isPending,
    pending: pending || unpin.isPending,
  };
}

/** Mark a task done from its card (swipe right), with Undo. */
export function useDoneWithUndo() {
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  // A promise, not mutate's onSuccess: the card is gone from its list before
  // the answer comes, and TanStack drops the callbacks of unmounted components.
  return (taskId: string) =>
    void complete.mutateAsync(taskId).then(
      () =>
        toast.success("Done", {
          action: { label: "Undo", onClick: () => reopen.mutate(taskId) },
        }),
      () => {}, // the global error toast explains it
    );
}

/** Open the task panel straight on its Move screen. */
export function useOpenMove() {
  const openPanel = useOpenPanel();
  return (taskId: string) => openPanel("task", taskId, { view: "move" });
}

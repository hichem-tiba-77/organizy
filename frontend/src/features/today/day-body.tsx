"use client";

import {
  ArrowRight,
  CalendarCheck,
  ListPlus,
  Pin as PinIcon,
  Plus,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToday } from "@/features/meta/api";
import { useOnline } from "@/lib/connection";
import { ApiError, type Agenda, type EventItem, type Task } from "@/lib/api";
import { addDays, formatLongDate } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { useOpenPanel } from "@/lib/panel";
import { cn } from "@/lib/utils";
import {
  useCarryOver,
  useCreatePin,
  useDeletePin,
  useMovePin,
  useReorderPins,
  useRestoreDayOrder,
  useRestorePinPlace,
  useSetOccurrence,
  useSetPinDone,
} from "./api";
import { pinDoneMessage } from "./logic";
import { PlanSheet } from "./plan-sheet";

import { DueTray, type PinActions, PinnedList } from "./today-pins";
import { RoutineList, Section, Timeline } from "./today-sections";

export const already = (e: unknown) =>
  e instanceof ApiError && e.status === 409;
export const ignore = () => {};

/**
 * One day's agenda. Every write targets `agenda.date`, the day on screen: while
 * another day loads (stale), the old list stays visible but read-only.
 * Toasts hang off mutateAsync promises, which settle for every call, even after
 * a quicker second call or an unmount (per-call mutate callbacks don't).
 */
export function DayBody({
  agenda,
  stale,
  onAddEvent,
  onEditEvent,
}: {
  agenda: Agenda;
  stale: boolean;
  onAddEvent: () => void;
  onEditEvent: (e: EventItem) => void;
}) {
  const date = agenda.date;
  const openPanel = useOpenPanel();
  const setPinDone = useSetPinDone(date);
  const setOccurrence = useSetOccurrence(date);
  const movePin = useMovePin();
  const unpin = useDeletePin(date);
  const createPin = useCreatePin();
  const reorder = useReorderPins();
  const restorePlace = useRestorePinPlace();
  const restoreOrder = useRestoreDayOrder();
  const carryOver = useCarryOver();
  const today = useToday();
  const online = useOnline(); // moving a whole day is done by the server
  const [bannerHidden, setBannerHidden] = useState(false);
  const [planning, setPlanning] = useState(false);

  const next = addDays(date, 1);
  const nextLabel = agenda.is_today ? "tomorrow" : formatLongDate(next);
  const dayLabel = agenda.is_today
    ? "today"
    : today && date === addDays(today, 1)
      ? "tomorrow"
      : formatLongDate(date);
  const unfinished = agenda.pins.filter((p) => !p.done);
  const order = agenda.pins.map((p) => p.id);

  const actions: PinActions = {
    disabled: stale,
    onCheck: (pin, done) => {
      if (done) haptic(12);
      setPinDone
        .mutateAsync({ pinId: pin.id, done })
        .then(() => {
          // Task pins only: unchecking a step never reopens a task that the
          // check auto-completed, so a step's Undo would undo only half.
          if (!done || pin.kind !== "task") return;
          toast.success(pinDoneMessage(pin), {
            action: {
              label: "Undo",
              onClick: () => setPinDone.mutate({ pinId: pin.id, done: false }),
            },
          });
        })
        .catch(ignore); // the global error toast explains it
    },
    onOpen: (pin) => openPanel("task", pin.task_id),
    onReorder: (ids) => reorder.mutate({ date, ids }),
    onTomorrow: (pin) =>
      movePin
        .mutateAsync({ pinId: pin.id, from: date, to: next })
        .then(() =>
          toast.success(`Moved to ${nextLabel}`, {
            action: {
              label: "Undo",
              onClick: () =>
                movePin
                  .mutateAsync({ pinId: pin.id, from: next, to: date })
                  .then(() => restorePlace(date, order, pin.id, pin.id))
                  .catch((e) =>
                    toast.error(
                      already(e) ? "It’s already back on that day" : e.message,
                    ),
                  ),
            },
          }),
        )
        .catch((e) =>
          toast.error(
            already(e) ? `Already pinned on ${nextLabel}` : e.message,
          ),
        ),
    onUnpin: (pin) =>
      unpin
        .mutateAsync(pin.id)
        .then(() =>
          toast.success("Unpinned", {
            action: {
              label: "Undo",
              onClick: () =>
                createPin
                  .mutateAsync({
                    date,
                    task_id: pin.kind === "task" ? pin.task_id : null,
                    step_id: pin.step_id,
                  })
                  .then((created) =>
                    restorePlace(date, order, pin.id, created.id),
                  )
                  .catch((e) =>
                    toast.error(
                      already(e) ? "It’s already pinned again" : e.message,
                    ),
                  ),
            },
          }),
        )
        .catch(ignore), // the global error toast explains a failed delete
  };

  const pinSuggestion = (task: Task) =>
    createPin
      .mutateAsync({ date, task_id: task.id })
      .then((created) => {
        haptic(8);
        toast.success("Pinned", {
          action: { label: "Undo", onClick: () => unpin.mutate(created.id) },
        });
      })
      .catch((e) => toast.error(already(e) ? "Already pinned" : e.message));

  // One move at a time (each takes the next position), then the old order.
  const undoCarryOver = async (ids: string[], to: string, from: string) => {
    try {
      for (const pinId of ids) {
        await movePin.mutateAsync({ pinId, from: to, to: from }).catch((e) => {
          if (!already(e)) throw e; // already back on that day: fine
        });
      }
      await restoreOrder(from, order);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const moveUnfinished = (from: string, label: string) =>
    carryOver
      .mutateAsync(from)
      .then((res) => {
        if (res.moved === 0) return toast.success("Nothing left to move");
        toast.success(`Moved ${res.moved} to ${label}`, {
          action:
            res.pin_ids.length > 0
              ? {
                  label: "Undo",
                  onClick: () => undoCarryOver(res.pin_ids, res.to_date, from),
                }
              : undefined,
        });
      })
      .catch(ignore);

  const hasTimeline = agenda.birthdays.length + agenda.events.length > 0;
  const hasPins = agenda.pins.length + agenda.suggestions.length > 0;
  const nothing = !hasTimeline && agenda.routine.length === 0 && !hasPins;

  return (
    <div
      className={cn("transition-opacity", stale && "opacity-60")}
      aria-busy={stale}
    >
      {agenda.is_today &&
        agenda.previous_day_unfinished > 0 &&
        !bannerHidden && (
          <div
            role="status"
            className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-primary-soft py-2 pr-2 pl-4 text-primary-soft-fg"
          >
            <span className="min-w-0 flex-1 text-meta font-medium">
              {agenda.previous_day_unfinished} unfinished from yesterday
            </span>
            <div className="flex">
              <Button
                variant="ghost"
                className="h-12 lg:h-9"
                onClick={() => setBannerHidden(true)}
              >
                Leave them
              </Button>
              <Button
                className="h-12 lg:h-9"
                disabled={stale || carryOver.isPending || !online}
                onClick={() => moveUnfinished(addDays(date, -1), "today")}
              >
                Bring them here
              </Button>
            </div>
          </div>
        )}

      {nothing && (
        <EmptyState
          icon={CalendarCheck}
          title={agenda.is_today ? "A clear day" : "Nothing planned yet"}
          hint="Pick what to work on from your open tasks, or add an event."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button className="h-12 lg:h-9" onClick={() => setPlanning(true)}>
                <ListPlus /> Plan this day
              </Button>
              <Button
                variant="outline"
                className="h-12 lg:h-9"
                onClick={onAddEvent}
              >
                <Plus /> Add event
              </Button>
            </div>
          }
        />
      )}

      {/* Desktop: what is fixed that day beside what you chose to do. */}
      <div
        className={cn(
          (hasTimeline || agenda.routine.length > 0) &&
            "lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-10",
        )}
      >
        <div>
          {hasTimeline && (
            <Section title="Schedule">
              <Timeline
                birthdays={agenda.birthdays}
                events={agenda.events}
                onEdit={onEditEvent}
              />
            </Section>
          )}

          {agenda.routine.length > 0 && (
            <Section
              title="Routine"
              aside={
                <span className="text-meta text-muted-text tabular-nums">
                  {agenda.routine.filter((r) => r.done).length}/
                  {agenda.routine.length}
                </span>
              }
            >
              <RoutineList
                items={agenda.routine}
                disabled={stale}
                onOpen={(id) => openPanel("task", id)}
                onCheck={(r, done) => {
                  if (done) haptic(12);
                  setOccurrence.mutate({ taskId: r.task_id, done });
                }}
              />
            </Section>
          )}
        </div>
        <div>
          {!nothing && (
            <Section
              title="Pinned"
              aside={
                <div className="flex items-center gap-1">
                  {agenda.pins.length > 0 && (
                    <span className="text-meta text-muted-text tabular-nums">
                      {agenda.pins.length - unfinished.length}/
                      {agenda.pins.length}
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    className="h-12 gap-1.5 text-primary lg:h-8"
                    disabled={stale}
                    onClick={() => setPlanning(true)}
                  >
                    <ListPlus /> Plan
                  </Button>
                </div>
              }
            >
              <div className="flex flex-col gap-3">
                {agenda.pins.length > 0 ? (
                  <PinnedList pins={agenda.pins} actions={actions} />
                ) : (
                  <button
                    type="button"
                    disabled={stale}
                    onClick={() => setPlanning(true)}
                    className="flex min-h-12 items-center gap-2 rounded-card border border-dashed border-strong px-4 text-left text-meta text-muted-text hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <PinIcon className="size-4 shrink-0" aria-hidden />
                    Nothing pinned yet. Tap to pick tasks for this day.
                  </button>
                )}
                {agenda.suggestions.length > 0 && (
                  <DueTray
                    tasks={agenda.suggestions}
                    isToday={agenda.is_today}
                    disabled={stale}
                    onPin={pinSuggestion}
                  />
                )}
                {unfinished.length > 0 && (
                  <Button
                    variant="outline"
                    className="h-12 self-start lg:h-9"
                    disabled={stale || carryOver.isPending || !online}
                    onClick={() => moveUnfinished(date, nextLabel)}
                  >
                    <ArrowRight /> Move {unfinished.length} unfinished to{" "}
                    {agenda.is_today ? "tomorrow" : "next day"}
                    {!online && " (needs a connection)"}
                  </Button>
                )}
              </div>
            </Section>
          )}
        </div>
      </div>

      {today && (
        <PlanSheet
          open={planning}
          onOpenChange={setPlanning}
          date={date}
          dayLabel={dayLabel}
          today={today}
        />
      )}
    </div>
  );
}

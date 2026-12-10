"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowRight,
  CalendarCheck,
  CalendarDays,
  Cake,
  GripVertical,
  MapPin,
  MoreVertical,
  Pin as PinIcon,
  PinOff,
  Plus,
  SquareArrowOutUpRight,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { CheckButton } from "@/components/check-button";
import { DateField } from "@/components/date-field";
import { RepeatIcon } from "@/components/pills";
import { Page, PageHeader } from "@/components/shell/page-header";
import { SpaceDot } from "@/components/space";
import { EmptyState, SkeletonCard, SkeletonList } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EventDialog } from "@/features/events/event-dialog";
import { useToday } from "@/features/meta/api";
import { useSpaceMap } from "@/features/spaces/api";
import { reorderIds } from "@/features/tasks/logic";
import {
  ApiError,
  type Agenda,
  type AgendaBirthday,
  type DayOverview,
  type EventItem,
  type Pin,
  type RoutineItem,
  type Task,
} from "@/lib/api";
import {
  addDays,
  formatLongDate,
  formatTime,
  formatWeekday,
} from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { useOpenPanel } from "@/lib/panel";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

import {
  useAgenda,
  useAgendaOverview,
  useCarryOver,
  useCreatePin,
  useDeletePin,
  useMovePin,
  useReorderPins,
  useRestorePinPlace,
  useSetOccurrence,
  useSetPinDone,
} from "./api";
import { dayChips, eventTimeRange } from "./logic";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The viewed day lives in ?date= (so a reload keeps it); no param = today. */
function useViewedDate(today: string | undefined) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get("date");
  const date = raw && ISO.test(raw) ? raw : today;
  const setDate = (next: string) => {
    const q = new URLSearchParams(params.toString());
    if (next === today) q.delete("date");
    else q.set("date", next);
    const s = q.toString();
    // Replace, not push: switching days shouldn't fill the Back history.
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };
  return [date, setDate] as const;
}

// --- Day strip -----------------------------------------------------------------

function dayState(o: DayOverview | undefined) {
  if (!o) return "empty";
  const total = o.pins + o.routine;
  if (total > 0 && o.pins_done + o.routine_done === total) return "done";
  return total + o.events + o.birthdays > 0 ? "busy" : "empty";
}

function DayStrip({
  today,
  value,
  onChange,
}: {
  today: string;
  value: string;
  onChange: (date: string) => void;
}) {
  const overview = useAgendaOverview(today, 7);
  const byDate = new Map(overview.data?.map((o) => [o.date, o]));
  const chips = dayChips(today, 7);
  const outside = !chips.some((c) => c.date === value);
  return (
    <div className="-mx-4 mb-6 flex items-center gap-2 lg:mx-0">
      <div
        role="group"
        aria-label="Day"
        className="flex snap-x snap-mandatory scroll-px-4 [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 lg:px-0"
      >
        {chips.map((c) => {
          const selected = c.date === value;
          const state = dayState(byDate.get(c.date));
          return (
            <button
              key={c.date}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(c.date)}
              className={cn(
                "relative flex h-16 min-w-16 shrink-0 snap-start flex-col items-center justify-center gap-0.5 rounded-xl border px-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                selected
                  ? "border-transparent bg-primary text-primary-fg"
                  : "border-subtle bg-surface hover:bg-muted",
              )}
            >
              <span className="text-meta font-semibold whitespace-nowrap">
                {c.label}
              </span>
              <span
                className={cn(
                  "flex items-center gap-1 text-micro whitespace-nowrap tabular-nums",
                  selected ? "text-primary-fg/85" : "text-muted-text",
                )}
              >
                {c.sub}
                {state !== "empty" && (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        "size-1.5 rounded-full",
                        state === "done"
                          ? "bg-success"
                          : selected
                            ? "bg-primary-fg"
                            : "bg-primary",
                      )}
                    />
                    <span className="sr-only">
                      {state === "done" ? ", all done" : ", has plans"}
                    </span>
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <DateField
        value={value}
        onChange={(d) => d && onChange(d)}
        today={today}
        label="Pick a day"
      >
        <button
          type="button"
          aria-label="Pick a day"
          aria-pressed={outside}
          className={cn(
            "mr-4 grid h-16 w-12 shrink-0 place-items-center rounded-xl border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:mr-0",
            outside
              ? "border-transparent bg-primary text-primary-fg"
              : "border-subtle bg-surface text-muted-text hover:bg-muted",
          )}
        >
          <CalendarDays className="size-5" aria-hidden />
        </button>
      </DateField>
    </div>
  );
}

// --- Sections ------------------------------------------------------------------

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="mb-8" aria-labelledby={id}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h2 id={id} className="text-section font-semibold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Space dot + name (or another label) under a row's title. */
function MetaLine({
  spaceId,
  text,
  archived,
}: {
  spaceId: string;
  text?: string;
  archived?: boolean;
}) {
  const space = useSpaceMap().get(spaceId);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-meta text-muted-text">
      <SpaceDot color={space?.color} />
      <span className="truncate">{text ?? space?.name ?? "Task"}</span>
      {archived && (
        <span className="shrink-0 rounded-full bg-muted px-1.5 text-micro">
          Archived space
        </span>
      )}
    </span>
  );
}

/** Birthdays, then events by time, on a thin vertical line through the dots. */
function Timeline({
  birthdays,
  events,
  onEdit,
}: {
  birthdays: AgendaBirthday[];
  events: EventItem[];
  onEdit: (e: EventItem) => void;
}) {
  const spaces = useSpaceMap();
  // The line's x = row padding (0.5rem) + time column (3rem) + gap (0.75rem) + half a dot (0.625rem).
  return (
    <ol className="relative flex flex-col gap-1 before:absolute before:top-3 before:bottom-3 before:left-[4.875rem] before:w-px before:bg-subtle">
      {birthdays.map((b) => (
        <li key={b.person_id}>
          <Link
            href={`/people/${b.person_id}`}
            className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="w-12 text-meta font-semibold text-muted-text">
              All day
            </span>
            <span className="relative z-10 grid size-5 place-items-center rounded-full bg-surface">
              <Cake className="size-4 text-primary" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {b.nickname || b.full_name}’s birthday
              </span>
              {b.age !== null && (
                <span className="text-meta text-muted-text">Turns {b.age}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
      {events.map((e) => {
        const space = e.space_id ? spaces.get(e.space_id) : undefined;
        return (
          <li key={e.id}>
            <button
              type="button"
              onClick={() => onEdit(e)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="w-12 text-meta font-semibold text-primary tabular-nums">
                {eventTimeRange(e.start_time, null)}
              </span>
              <span className="relative z-10 grid size-5 place-items-center rounded-full bg-surface">
                <span
                  style={space ? spaceStyle(space.color) : undefined}
                  className={cn(
                    "size-2.5 rounded-full border-2 bg-surface",
                    space ? "border-space" : "border-primary",
                  )}
                  aria-hidden
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.title}</span>
                {(e.end_time || e.location || space) && (
                  <span className="flex items-center gap-1.5 text-meta text-muted-text">
                    {e.end_time && (
                      <span className="shrink-0 tabular-nums">
                        until {formatTime(e.end_time)}
                      </span>
                    )}
                    {e.location && (
                      <span className="flex min-w-0 items-center gap-1">
                        <MapPin className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{e.location}</span>
                      </span>
                    )}
                    {space && (
                      <span className="shrink-0 truncate">{space.name}</span>
                    )}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The 22px check in a 48px box of its own (its hit area overlaps nothing). */
function RowCheck(props: React.ComponentProps<typeof CheckButton>) {
  return (
    <span className="shrink-0 p-3">
      <CheckButton {...props} />
    </span>
  );
}

function RoutineList({
  items,
  onCheck,
  onOpen,
  disabled,
}: {
  items: RoutineItem[];
  onCheck: (item: RoutineItem, done: boolean) => void;
  onOpen: (taskId: string) => void;
  disabled: boolean;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((r) => (
        <li
          key={r.task_id}
          className="flex min-h-16 items-center rounded-card border border-subtle bg-surface pr-3 pl-1 shadow-card"
        >
          <RowCheck
            checked={r.done}
            onChange={(done) => onCheck(r, done)}
            label={r.title}
            disabled={disabled}
          />
          <button
            type="button"
            onClick={() => onOpen(r.task_id)}
            className="flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded-lg py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "truncate",
                  r.done && "text-muted-text line-through",
                )}
              >
                {r.title}
              </span>
              <RepeatIcon className="shrink-0" />
            </span>
            <MetaLine spaceId={r.space_id} />
          </button>
        </li>
      ))}
    </ul>
  );
}

type PinActions = {
  onCheck: (pin: Pin, done: boolean) => void;
  onOpen: (pin: Pin) => void;
  onTomorrow: (pin: Pin) => void;
  onUnpin: (pin: Pin) => void;
  onReorder: (ids: string[]) => void;
  /** The list on screen is the previous day's, still loading the new one. */
  disabled: boolean;
};

function PinRow({ pin, actions }: { pin: Pin; actions: PinActions }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: pin.id, disabled: actions.disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex min-h-16 items-center rounded-card border border-subtle bg-surface pr-1 shadow-card",
        isDragging && "relative z-10 shadow-panel",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${pin.title}`}
        className="grid size-12 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing disabled:cursor-default"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <RowCheck
        checked={pin.done}
        onChange={(done) => actions.onCheck(pin, done)}
        label={pin.title}
        disabled={actions.disabled}
      />
      <button
        type="button"
        onClick={() => actions.onOpen(pin)}
        className="flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded-lg py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span
          className={cn("truncate", pin.done && "text-muted-text line-through")}
        >
          {pin.title}
        </span>
        <MetaLine
          spaceId={pin.space_id}
          text={pin.kind === "step" ? `Step of ${pin.task_title}` : undefined}
          archived={pin.space_archived}
        />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label={`More for ${pin.title}`}
            className="size-12 lg:size-10"
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            onSelect={() => actions.onOpen(pin)}
          >
            <SquareArrowOutUpRight /> Open task
          </DropdownMenuItem>
          {!pin.done && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              disabled={actions.disabled}
              onSelect={() => actions.onTomorrow(pin)}
            >
              <ArrowRight /> Move to next day
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            disabled={actions.disabled}
            onSelect={() => actions.onUnpin(pin)}
          >
            <PinOff /> Unpin
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function PinnedList({ pins, actions }: { pins: Pin[]; actions: PinActions }) {
  const ids = pins.map((p) => p.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Phone: a short press on the handle starts the drag, so scrolling still works.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    haptic(8);
    actions.onReorder(reorderIds(ids, String(active.id), String(over.id)));
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={() => haptic(8)}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            "Press space or enter to pick up a pinned item, the arrow keys to move it, and space or enter again to drop it.",
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-2">
          {pins.map((pin) => (
            <PinRow key={pin.id} pin={pin} actions={actions} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function DueTray({
  tasks,
  isToday,
  disabled,
  onPin,
}: {
  tasks: Task[];
  isToday: boolean;
  disabled: boolean;
  onPin: (task: Task) => void;
}) {
  const spaces = useSpaceMap();
  return (
    <div className="rounded-card border border-dashed border-strong p-2">
      <p className="px-2 pt-1 pb-2 text-meta font-medium text-muted-text">
        {isToday ? "Due today – pin them?" : "Due this day – pin them?"}
      </p>
      <ul className="flex flex-col">
        {tasks.map((t) => (
          <li key={t.id} className="flex min-h-12 items-center gap-2 pl-2">
            <SpaceDot
              color={spaces.get(t.space_id)?.color}
              label={spaces.get(t.space_id)?.name}
            />
            <span className="min-w-0 flex-1 truncate">{t.title}</span>
            <Button
              variant="ghost"
              className="h-12 gap-1.5 text-primary lg:h-9"
              disabled={disabled}
              onClick={() => onPin(t)}
              aria-label={`Pin ${t.title}`}
            >
              <PinIcon /> Pin
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// --- Page ----------------------------------------------------------------------

export function TodaySkeleton() {
  return (
    <Page className="max-w-2xl">
      <PageHeader title="Today" />
      <div className="mb-6 flex gap-2" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <SkeletonCard key={i} lines={1} className="h-16 w-16 shrink-0" />
        ))}
      </div>
      <SkeletonList count={3} />
    </Page>
  );
}

const already = (e: unknown) => e instanceof ApiError && e.status === 409;
const ignore = () => {};

/**
 * One day's agenda. Every write targets `agenda.date`, the day on screen: while
 * another day loads (stale), the old list stays visible but read-only.
 * Toasts hang off mutateAsync promises, which settle for every call, even after
 * a quicker second call or an unmount (per-call mutate callbacks don't).
 */
function DayBody({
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
  const carryOver = useCarryOver();
  const [bannerHidden, setBannerHidden] = useState(false);

  const next = addDays(date, 1);
  const nextLabel = agenda.is_today ? "tomorrow" : formatLongDate(next);
  const unfinished = agenda.pins.filter((p) => !p.done);
  const order = agenda.pins.map((p) => p.id);

  const actions: PinActions = {
    disabled: stale,
    onCheck: (pin, done) => {
      if (done) haptic(12);
      setPinDone.mutate({ pinId: pin.id, done });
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
      .then(() => {
        haptic(8);
        toast.success("Pinned");
      })
      .catch((e) => toast.error(already(e) ? "Already pinned" : e.message));

  const moveUnfinished = (from: string, label: string) =>
    carryOver
      .mutateAsync(from)
      .then((res) =>
        toast.success(
          res.moved === 0
            ? "Nothing left to move"
            : `Moved ${res.moved} to ${label}`,
        ),
      )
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
                disabled={stale || carryOver.isPending}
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
          hint="Pin tasks from their cards or the task panel, or add an event."
          action={
            <Button onClick={onAddEvent}>
              <Plus /> Add event
            </Button>
          }
        />
      )}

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

      {!nothing && (
        <Section
          title="Pinned"
          aside={
            agenda.pins.length > 0 && (
              <span className="text-meta text-muted-text tabular-nums">
                {agenda.pins.length - unfinished.length}/{agenda.pins.length}
              </span>
            )
          }
        >
          <div className="flex flex-col gap-3">
            {agenda.pins.length > 0 ? (
              <PinnedList pins={agenda.pins} actions={actions} />
            ) : (
              <p className="flex items-center gap-2 text-meta text-muted-text">
                <PinIcon className="size-4 shrink-0" aria-hidden />
                Pin tasks to this day from their cards or the task panel.
              </p>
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
                disabled={stale || carryOver.isPending}
                onClick={() => moveUnfinished(date, nextLabel)}
              >
                <ArrowRight /> Move {unfinished.length} unfinished to{" "}
                {agenda.is_today ? "tomorrow" : "next day"}
              </Button>
            )}
          </div>
        </Section>
      )}
    </div>
  );
}

export function TodayView() {
  const today = useToday();
  const [date, setDate] = useViewedDate(today);
  const agenda = useAgenda(date);
  const [dialog, setDialog] = useState<{
    open: boolean;
    event: EventItem | null;
  }>({ open: false, event: null });

  if (!today || !date) return <TodaySkeleton />;

  const title =
    date === today
      ? "Today"
      : date === addDays(today, 1)
        ? "Tomorrow"
        : formatWeekday(date);

  return (
    <Page className="max-w-2xl">
      <PageHeader
        title={title}
        subtitle={formatLongDate(date)}
        actions={
          <Button
            variant="outline"
            className="h-12 lg:h-9"
            onClick={() => setDialog({ open: true, event: null })}
          >
            <Plus /> Event
          </Button>
        }
      />
      <DayStrip today={today} value={date} onChange={setDate} />

      {agenda.isPending ? (
        <SkeletonList count={2} />
      ) : agenda.isError ? (
        <EmptyState
          icon={CalendarCheck}
          title="This day didn’t load"
          hint={agenda.error.message}
          action={<Button onClick={() => agenda.refetch()}>Try again</Button>}
        />
      ) : (
        <DayBody
          // A new day starts fresh (e.g. a hidden banner comes back).
          key={agenda.data.date}
          agenda={agenda.data}
          stale={agenda.isPlaceholderData}
          onAddEvent={() => setDialog({ open: true, event: null })}
          onEditEvent={(event) => setDialog({ open: true, event })}
        />
      )}

      <EventDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        event={dialog.event}
        date={date}
      />
    </Page>
  );
}

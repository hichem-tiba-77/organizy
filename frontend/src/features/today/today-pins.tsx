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
  Check,
  GripVertical,
  MoreVertical,
  Pin as PinIcon,
  PinOff,
  SquareArrowOutUpRight,
} from "lucide-react";
import { PriorityPill } from "@/components/pills";
import { SpaceDot } from "@/components/space";
import { SwipeActions } from "@/components/swipe-actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSpaceMap } from "@/features/spaces/api";
import { reorderIds } from "@/features/tasks/logic";
import { type Pin, type Task } from "@/lib/api";
import { sayNames } from "@/lib/dnd-announce";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

import { MetaLine, RowCheck } from "./today-sections";

export type PinActions = {
  onCheck: (pin: Pin, done: boolean) => void;
  onOpen: (pin: Pin) => void;
  onTomorrow: (pin: Pin) => void;
  onUnpin: (pin: Pin) => void;
  onReorder: (ids: string[]) => void;
  /** The list on screen is the previous day's, still loading the new one. */
  disabled: boolean;
};

export function PinRow({ pin, actions }: { pin: Pin; actions: PinActions }) {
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
      className={cn(isDragging && "relative z-10")}
    >
      {/* Phone: swipe right to check (or uncheck), left for next day / unpin. */}
      <SwipeActions
        right={
          actions.disabled
            ? undefined
            : {
                label: pin.done ? "Uncheck" : "Done",
                icon: Check,
                onAction: () => actions.onCheck(pin, !pin.done),
              }
        }
        left={
          actions.disabled
            ? []
            : [
                ...(pin.done
                  ? []
                  : [
                      {
                        label: "Next day",
                        icon: ArrowRight,
                        onAction: () => actions.onTomorrow(pin),
                      },
                    ]),
                {
                  label: "Unpin",
                  icon: PinOff,
                  onAction: () => actions.onUnpin(pin),
                },
              ]
        }
      >
        <div
          className={cn(
            "flex min-h-16 items-center rounded-card border border-subtle bg-surface pr-1 shadow-card",
            isDragging && "shadow-panel",
          )}
        >
          <button
            type="button"
            data-no-swipe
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
              className={cn(
                "line-clamp-2 break-words",
                pin.done && "text-muted-text line-through",
              )}
            >
              {pin.title}
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <MetaLine
                spaceId={pin.space_id}
                text={
                  pin.kind === "step" ? `Step of ${pin.task_title}` : undefined
                }
                archived={pin.space_archived}
              />
              {pin.priority === "high" && !pin.done && (
                <PriorityPill priority="high" className="h-5" />
              )}
            </span>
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
        </div>
      </SwipeActions>
    </li>
  );
}

export function PinnedList({
  pins,
  actions,
}: {
  pins: Pin[];
  actions: PinActions;
}) {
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
        announcements: sayNames(
          (id) => pins.find((p) => p.id === id)?.title ?? "item",
        ),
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

export function DueTray({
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
            <span className="line-clamp-2 min-w-0 flex-1 break-words">
              {t.title}
            </span>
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

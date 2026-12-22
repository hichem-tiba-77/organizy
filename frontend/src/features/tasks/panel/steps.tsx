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
  ArrowDown,
  ArrowUp,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CalendarX,
  EllipsisVertical,
  GripVertical,
  ListChecks,
  Plus,
  Trash2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { CheckButton } from "@/components/check-button";
import { DateField } from "@/components/date-field";
import { InlineText } from "@/components/inline-text";
import { DueChip, WEIGHT_LABEL, WeightChip } from "@/components/pills";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  isTempId,
  useAddStep,
  useDeleteStep,
  useReorderSteps,
  useSetStepDone,
  useUpdateStep,
} from "@/features/tasks/api";
import { useTodayPin } from "@/features/tasks/card-actions";
import { nextWeight, reorderIds } from "@/features/tasks/logic";
import type { Step, StepMutation, TaskDetail } from "@/lib/api";
import { sayNames } from "@/lib/dnd-announce";
import { useDraft } from "@/lib/drafts";
import { qk } from "@/lib/query";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

type StepActions = {
  onCheck: (step: Step, done: boolean) => void;
  onRename: (step: Step, title: string) => void;
  onWeight: (step: Step) => void;
  onDue: (step: Step, due: string | null) => void;
  onDelete: (step: Step) => void;
  /** One place up (-1) or down (1): sorting without dragging. */
  onMove: (step: Step, by: -1 | 1) => void;
};

function StepRow({
  step,
  today,
  actions,
  first,
  last,
}: {
  first: boolean;
  last: boolean;
  step: Step;
  today: string | undefined;
  actions: StepActions;
}) {
  const pending = isTempId(step.id);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.id, disabled: pending });
  const [dateOpen, setDateOpen] = useState(false);
  const pin = useTodayPin({ step_id: step.id });
  const weight = WEIGHT_LABEL[step.weight] ?? WEIGHT_LABEL[1];

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "relative flex items-start gap-0.5 rounded-lg bg-surface",
        isDragging && "z-10 shadow-panel ring-2 ring-primary/40",
        pending && "opacity-60",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        disabled={pending}
        aria-label={`Reorder ${step.title}`}
        className="grid h-12 w-12 shrink-0 cursor-grab touch-none place-items-center rounded-md text-faint hover:text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing lg:h-10 lg:w-6"
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <span className="grid size-12 shrink-0 place-items-center lg:size-10">
        <CheckButton
          checked={step.done}
          disabled={pending}
          label={`${step.done ? "Uncheck" : "Check"} ${step.title}`}
          onChange={(done) => actions.onCheck(step, done)}
          className="m-0"
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        {pending ? (
          // Not saved yet: no id to rename it with.
          <span className="py-3 leading-6 lg:py-2">{step.title}</span>
        ) : (
          <InlineText
            value={step.title}
            label="Step"
            onSave={(title) => actions.onRename(step, title)}
            className={cn(
              "w-full py-3 leading-6 lg:py-2",
              step.done && "text-muted-text line-through",
            )}
          />
        )}
        {step.due_date && (
          <DateField
            value={step.due_date}
            onChange={(d) => actions.onDue(step, d)}
            today={today}
            label={`Due date of ${step.title}`}
          >
            <button
              type="button"
              className="group/due -mt-3 flex h-12 items-center self-start focus-visible:outline-none lg:-mt-2 lg:h-9"
              aria-label={`Due ${step.due_date}. Change`}
            >
              {today && (
                <DueChip
                  due={step.due_date}
                  today={today}
                  done={step.done}
                  className="ring-ring ring-offset-2 ring-offset-surface group-focus-visible/due:ring-2"
                />
              )}
            </button>
          </DateField>
        )}
        {pin.pinned && (
          // pointer-events-none: it overlaps the tap area above it.
          <span className="pointer-events-none -mt-2 mb-1 flex items-center gap-1 text-micro font-medium text-primary lg:-mt-1">
            <CalendarCheck className="size-3.5" aria-hidden /> On Today
          </span>
        )}
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() => actions.onWeight(step)}
        aria-label={`Weight: ${weight.long}. Change`}
        className="grid size-12 shrink-0 place-items-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:size-10"
      >
        <WeightChip weight={step.weight} className="hover:text-text" />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={pending}
            aria-label={`More for ${step.title}`}
            className="text-muted-text lg:size-10"
          >
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            onSelect={() => setDateOpen(true)}
          >
            <CalendarDays /> {step.due_date ? "Change due date" : "Due date…"}
          </DropdownMenuItem>
          {step.due_date && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              onSelect={() => actions.onDue(step, null)}
            >
              <CalendarDays /> Remove due date
            </DropdownMenuItem>
          )}
          {(pin.pinned || !step.done) && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              disabled={!pin.ready || pin.pending}
              onSelect={pin.toggle}
            >
              {pin.pinned ? (
                <>
                  <CalendarX /> Remove from Today
                </>
              ) : (
                <>
                  <CalendarPlus /> Pin to today
                </>
              )}
            </DropdownMenuItem>
          )}
          {!first && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              onSelect={() => actions.onMove(step, -1)}
            >
              <ArrowUp /> Move up
            </DropdownMenuItem>
          )}
          {!last && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              onSelect={() => actions.onMove(step, 1)}
            >
              <ArrowDown /> Move down
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            className="min-h-12 lg:min-h-8"
            onSelect={() => actions.onDelete(step)}
          >
            <Trash2 /> Delete step
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* Opened from the menu: anchored at the row's end. */}
      <DateField
        value={step.due_date}
        onChange={(d) => actions.onDue(step, d)}
        today={today}
        label={`Due date of ${step.title}`}
        open={dateOpen}
        onOpenChange={setDateOpen}
        align="end"
      />
    </li>
  );
}

/**
 * "Add a step": Enter or the Add button saves and keeps the field ready for
 * the next one, like the other add fields (the button waits for text).
 */
function AddStep({
  taskId,
  onAdd,
}: {
  taskId: string;
  onAdd: (title: string) => Promise<unknown>;
}) {
  const [text, setText] = useDraft(`step:${taskId}`);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form
      className="flex items-center gap-1 rounded-lg pl-10 lg:pl-6"
      onSubmit={(e) => {
        e.preventDefault();
        const title = text.trim();
        if (!title) return;
        setText("");
        onAdd(title).catch(() => setText((now) => now || title));
        ref.current?.focus();
      }}
    >
      <span className="grid size-12 shrink-0 place-items-center text-faint lg:size-10">
        <Plus className="size-5" aria-hidden />
      </span>
      <input
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={200}
        placeholder="Add a step"
        aria-label="Add a step"
        enterKeyHint="next"
        className="h-12 min-w-0 flex-1 rounded-md bg-transparent px-1.5 placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-10"
      />
      <Button
        type="submit"
        disabled={!text.trim()}
        // Keeps focus (and the phone keyboard) in the field.
        onMouseDown={(e) => e.preventDefault()}
        aria-label="Add step"
        className="shrink-0"
      >
        Add
      </Button>
    </form>
  );
}

/**
 * The checklist. Steps are checked, renamed, re-weighted, dated, reordered and
 * deleted in place; every change is optimistic and the progress bar above
 * follows the server's answer.
 */
export function StepsSection({
  taskId,
  steps,
  today,
  onChecked,
}: {
  taskId: string;
  steps: Step[];
  today: string | undefined;
  /** The server's answer to a check (the panel decides whether to celebrate). */
  onChecked: (res: StepMutation | null) => void;
}) {
  const setDone = useSetStepDone();
  const update = useUpdateStep(taskId);
  const add = useAddStep(taskId);
  const remove = useDeleteStep(taskId);
  const reorder = useReorderSteps(taskId);
  const queryClient = useQueryClient();
  const sorted = [...steps].sort((a, b) => a.position - b.position);
  const ids = sorted.map((s) => s.id);
  const doneCount = steps.filter((s) => s.done).length;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const next = reorderIds(ids, String(active.id), String(over.id));
    if (next.some(isTempId)) return;
    haptic(8);
    reorder.mutate(next);
  };

  /**
   * Undo a delete: re-create the step as it was (created done, which is not a
   * check, so it can't auto-complete the task), then put it back in its place
   * among the steps that exist now.
   */
  const restore = async (step: Step, order: string[]) => {
    const res = await add.mutateAsync({
      title: step.title,
      weight: step.weight as 1 | 2 | 3,
      due_date: step.due_date,
      done: step.done,
    });
    const now = queryClient
      .getQueryData<TaskDetail>(qk.task(taskId))
      ?.steps.map((s) => s.id)
      .filter((id) => !isTempId(id));
    if (!now || !res) return;
    const back = order
      .map((id) => (id === step.id ? res.step.id : id))
      .filter((id) => id === res.step.id || now.includes(id));
    // Steps added since the delete keep their place at the end.
    reorder.mutate([...back, ...now.filter((id) => !back.includes(id))]);
  };

  const actions: StepActions = {
    onMove: (step, by) => {
      const other = ids[ids.indexOf(step.id) + by];
      if (!other || ids.some(isTempId)) return;
      reorder.mutate(reorderIds(ids, step.id, other));
    },
    onCheck: (step, done) => {
      haptic(done ? 12 : 6);
      setDone.mutate(
        { stepId: step.id, done, taskId },
        { onSuccess: onChecked },
      );
    },
    onRename: (step, title) =>
      update.mutate({ stepId: step.id, body: { title } }),
    onWeight: (step) =>
      update.mutate({
        stepId: step.id,
        body: { weight: nextWeight(step.weight) },
      }),
    onDue: (step, due_date) =>
      update.mutate({ stepId: step.id, body: { due_date } }),
    onDelete: (step) => {
      const order = ids;
      // Optimistic: the toast shows at once (a per-call onSuccess would be
      // skipped if another delete follows quickly or the panel closes).
      remove.mutate(step.id);
      toast.success("Step deleted", {
        action: { label: "Undo", onClick: () => void restore(step, order) },
      });
    },
  };

  return (
    <section aria-labelledby="h-steps" className="flex flex-col">
      <div className="mb-1 flex min-h-8 items-center gap-2">
        <h3 id="h-steps" className="text-section font-semibold">
          Steps
        </h3>
        {steps.length > 0 && (
          <span className="rounded-full bg-surface-sunken px-2 text-micro font-medium text-muted-text tabular-nums">
            {doneCount}/{steps.length}
          </span>
        )}
      </div>
      {steps.length === 0 && (
        <p className="mb-1 flex items-center gap-2 text-meta text-muted-text">
          <ListChecks className="size-4 shrink-0" aria-hidden />
          Break it into steps: the bar fills as you check them.
        </p>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements: sayNames(
            (id) => sorted.find((s) => s.id === id)?.title ?? "step",
          ),
          screenReaderInstructions: {
            draggable:
              "To reorder a step, press space or enter on its handle, use the arrow keys, then press space or enter again.",
          },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="-ml-2 flex flex-col lg:-ml-1">
            {sorted.map((s, i) => (
              <StepRow
                key={s.id}
                step={s}
                today={today}
                actions={actions}
                first={i === 0}
                last={i === sorted.length - 1}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <div className="-ml-2 lg:-ml-1">
        <AddStep
          taskId={taskId}
          onAdd={(title) => add.mutateAsync({ title, weight: 1 })}
        />
      </div>
    </section>
  );
}

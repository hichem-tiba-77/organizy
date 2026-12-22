"use client";

import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowRightLeft,
  CalendarPlus,
  Check,
  ChevronDown,
  EllipsisVertical,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { AddField } from "@/components/add-field";
import { TaskCard } from "@/components/task-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCreateTask } from "@/features/tasks/api";
import type { Department, Task } from "@/lib/api";
import { type Column } from "@/lib/board";
import { useIsDesktop } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { SwipeActions } from "@/components/swipe-actions";
import {
  useDoneWithUndo,
  useOpenMove,
  usePinToday,
} from "@/features/tasks/card-actions";

export function SortableTask({
  task,
  today,
  onOpen,
}: {
  task: Task;
  today?: string;
  onOpen: (id: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id });
  const pin = usePinToday();
  const done = useDoneWithUndo();
  const move = useOpenMove();
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && "opacity-40")}
    >
      <SwipeActions
        right={
          // Waiting tasks aren't done in one swipe (it clears what they wait on).
          task.status === "done" || task.status === "waiting"
            ? undefined
            : { label: "Done", icon: Check, onAction: () => done(task.id) }
        }
        left={[
          ...(pin.ready
            ? [
                {
                  label: "Pin to today",
                  icon: CalendarPlus,
                  onAction: () => pin.pinToday({ task_id: task.id }),
                },
              ]
            : []),
          {
            label: "Move",
            icon: ArrowRightLeft,
            onAction: () => move(task.id),
          },
        ]}
      >
        <TaskCard
          task={task}
          today={today}
          onOpen={() => onOpen(task.id)}
          onDone={() => done(task.id)}
          dragHandle={
            <button
              type="button"
              data-no-swipe
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label={`Drag ${task.title}`}
              className="relative z-10 -my-3 -mr-3 grid w-12 shrink-0 cursor-grab touch-none place-items-center self-stretch rounded-md text-faint hover:text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing lg:w-8"
            >
              <GripVertical className="size-4" aria-hidden />
            </button>
          }
        />
      </SwipeActions>
    </div>
  );
}

export function AddTaskInline({
  spaceId,
  departmentId,
}: {
  spaceId: string;
  departmentId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const create = useCreateTask();
  // After Cancel / Escape, focus goes back to "Add task" (not lost to the page).
  const refocus = useRef(false);
  if (!open) {
    return (
      <Button
        ref={(el) => {
          if (el && refocus.current) {
            refocus.current = false;
            el.focus();
          }
        }}
        variant="ghost"
        className="justify-start text-muted-text"
        onClick={() => setOpen(true)}
      >
        <Plus /> Add task
      </Button>
    );
  }
  const close = () => {
    refocus.current = true;
    setTitle("");
    setOpen(false);
  };
  return (
    <AddField
      autoFocus
      value={title}
      onChange={setTitle}
      // Stays open for the next one (Add, Add, Add... or Enter).
      onSubmit={(value) => {
        create.mutate({
          space_id: spaceId,
          department_id: departmentId,
          title: value,
        });
        setTitle("");
      }}
      onCancel={close}
      onBlur={() => !title.trim() && setOpen(false)}
      placeholder="Task title"
      label="New task title"
      submitAriaLabel="Add task"
      enterKeyHint="next"
    />
  );
}

export function ColumnMenu({
  department,
  isFirst,
  isLast,
  onRename,
  onMove,
  onDelete,
  focusOnMount,
}: {
  /** Back from renaming: focus returns here, not to the page. */
  focusOnMount?: () => void;
  department: Department;
  isFirst: boolean;
  isLast: boolean;
  onRename: () => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const isDesktop = useIsDesktop();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={(el) => {
            if (el && focusOnMount) {
              el.focus();
              focusOnMount();
            }
          }}
          variant="ghost"
          size="icon"
          aria-label={`${department.name} options`}
        >
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onRename}>
          <Pencil /> Rename
        </DropdownMenuItem>
        {/* Columns run left to right on desktop, top to bottom on phone. */}
        <DropdownMenuItem disabled={isFirst} onSelect={() => onMove(-1)}>
          {isDesktop ? <ArrowLeft /> : <ArrowUp />}
          {isDesktop ? "Move left" : "Move up"}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isLast} onSelect={() => onMove(1)}>
          {isDesktop ? <ArrowRight /> : <ArrowDown />}
          {isDesktop ? "Move right" : "Move down"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2 /> Delete department
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BoardColumn({
  column,
  ids,
  tasksById,
  spaceId,
  today,
  onOpen,
  menu,
  renaming,
  onRenamed,
  only,
}: {
  column: Column;
  ids: string[];
  tasksById: Map<string, Task>;
  spaceId: string;
  today?: string;
  onOpen: (id: string) => void;
  menu?: React.ReactNode;
  renaming: boolean;
  onRenamed: (name: string | null) => void;
  /** No departments at all: the group is just "Tasks". */
  only?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.key });
  const [collapsed, setCollapsed] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const name = column.department?.name ?? (only ? "Tasks" : "No department");
  const bodyId = `col-${column.key}`;
  return (
    <section
      aria-label={name}
      className="flex flex-col rounded-card bg-surface-sunken/70 p-2 lg:max-h-[calc(100dvh-14rem)] lg:w-[300px] lg:shrink-0"
    >
      <header className="flex min-h-11 items-center gap-1 pl-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          className="-ml-2 grid size-12 place-items-center rounded-md text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden"
        >
          <ChevronDown
            className={cn(
              "size-4 transition-transform",
              collapsed && "-rotate-90",
            )}
            aria-hidden
          />
          <span className="sr-only">
            {collapsed ? "Expand" : "Collapse"} {name}
          </span>
        </button>
        {renaming && column.department ? (
          <RenameInput initial={name} onDone={onRenamed} />
        ) : (
          <h3
            className={cn(
              "min-w-0 flex-1 truncate font-semibold",
              !column.department && !only && "text-muted-text",
            )}
          >
            {name}
          </h3>
        )}
        {/* While renaming, the field gets the whole row. */}
        {!(renaming && column.department) && (
          <>
            <span className="rounded-full bg-surface px-2 text-micro font-medium text-muted-text tabular-nums">
              {ids.length}
            </span>
            {menu}
          </>
        )}
      </header>
      <div
        id={bodyId}
        ref={setNodeRef}
        className={cn(
          "flex min-h-16 flex-col gap-2 overflow-y-auto rounded-lg p-1 transition-colors",
          isOver && "bg-primary-soft/60",
          collapsed && "hidden lg:flex",
        )}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {ids.map((id) => {
            const task = tasksById.get(id);
            return task ? (
              <SortableTask
                key={id}
                task={task}
                today={today}
                onOpen={onOpen}
              />
            ) : null;
          })}
        </SortableContext>
        {ids.length === 0 && (
          <p className="px-2 py-3 text-center text-meta text-faint">
            <span className="lg:hidden">No tasks yet</span>
            <span className="hidden lg:inline">Drop tasks here</span>
          </p>
        )}
        <AddTaskInline
          spaceId={spaceId}
          departmentId={column.department?.id ?? null}
        />
        {column.done.length > 0 && (
          <div className="mt-1 flex flex-col gap-2">
            <Button
              variant="ghost"
              className="justify-start text-muted-text"
              aria-expanded={showDone}
              onClick={() => setShowDone((s) => !s)}
            >
              <ChevronDown
                className={cn(
                  "transition-transform",
                  !showDone && "-rotate-90",
                )}
              />
              Done · {column.done.length}
            </Button>
            {showDone &&
              column.done.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  today={today}
                  onOpen={() => onOpen(t.id)}
                />
              ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function RenameInput({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const changed = (v: string) => (v && v !== initial ? v : null);
  return (
    <AddField
      autoFocus
      value={value}
      onChange={setValue}
      maxLength={60}
      label="Department name"
      submitLabel="Save"
      submitAriaLabel="Save department name"
      compact
      keepFocus={false}
      onSubmit={(v) => onDone(changed(v))}
      onCancel={() => onDone(null)}
      // Tapping away saves too, like other edit-in-place fields.
      onBlur={() => onDone(changed(value.trim()))}
      className="flex-1"
    />
  );
}

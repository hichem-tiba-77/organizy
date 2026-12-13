"use client";

import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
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
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowRightLeft,
  CalendarPlus,
  Check,
  ChevronDown,
  EllipsisVertical,
  GripVertical,
  ListTodo,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { AddField } from "@/components/add-field";
import { CharsLeft } from "@/components/chars-left";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useShell } from "@/components/shell/shell-context";
import { EmptyState } from "@/components/states";
import { TaskCard } from "@/components/task-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  useCreateDepartment,
  useDeleteDepartment,
  useRenameDepartment,
  useReorderDepartments,
} from "@/features/spaces/api";
import { useBoardDrop, useCreateTask, useMoveTask } from "@/features/tasks/api";
import { movedLabel } from "@/features/tasks/logic";
import { pointerOf, spaceDropAt } from "@/features/spaces/sidebar-drop";
import type { Department, Task } from "@/lib/api";
import {
  applyLayout,
  buildColumns,
  departmentOf,
  findColumn,
  layoutOf,
  moveInLayout,
  type Column,
  type Layout,
} from "@/lib/board";
import { useIsDesktop } from "@/hooks/use-media-query";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { SwipeActions } from "@/components/swipe-actions";
import {
  useDoneWithUndo,
  useOpenMove,
  usePinToday,
} from "@/features/tasks/card-actions";

function SortableTask({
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
          dragHandle={
            <button
              type="button"
              data-no-swipe
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label={`Drag ${task.title}`}
              className="relative z-10 -my-3 -ml-2 grid w-12 shrink-0 cursor-grab touch-none place-items-center self-stretch rounded-md text-faint hover:text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing lg:-my-1 lg:w-8"
            >
              <GripVertical className="size-4" aria-hidden />
            </button>
          }
        />
      </SwipeActions>
    </div>
  );
}

function AddTaskInline({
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

function ColumnMenu({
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

function BoardColumn({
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

function RenameInput({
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

function AddDepartment({ spaceId }: { spaceId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const create = useCreateDepartment(spaceId);
  const refocus = useRef(false);
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open)
      slot.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);
  return (
    // Closed, it's narrow so it fits beside the columns on desktop instead of
    // being cut off at the board's edge; open, it scrolls itself into view.
    <div
      className={cn("lg:shrink-0", open ? "lg:w-[300px]" : "lg:w-44")}
      ref={slot}
    >
      {open ? (
        <div className="rounded-card bg-surface-sunken/70 p-3">
          {/* Stays open for the next one (several departments in a row);
              Cancel, Escape or tapping away with it empty closes it. */}
          <AddField
            autoFocus
            value={name}
            onChange={setName}
            maxLength={60}
            placeholder="Department name"
            label="New department name"
            submitAriaLabel="Add department"
            enterKeyHint="next"
            onSubmit={(value) =>
              create.mutateAsync(value).then((d) => {
                setName("");
                toast.success(`“${d.name}” added`, { id: "department-added" });
              })
            }
            onCancel={() => {
              refocus.current = true;
              setName("");
              setOpen(false);
            }}
            onBlur={() => !name.trim() && setOpen(false)}
          />
          <CharsLeft value={name} max={60} />
        </div>
      ) : (
        <Button
          ref={(el) => {
            if (el && refocus.current) {
              refocus.current = false;
              el.focus();
            }
          }}
          variant="outline"
          className="w-full border-dashed lg:h-11"
          onClick={() => setOpen(true)}
        >
          <Plus /> Department
        </Button>
      )}
    </div>
  );
}

/** Departments as Kanban columns (desktop) or collapsible sections (phone). */
export function Board({
  spaceId,
  departments,
  tasks,
  today,
  onOpen,
}: {
  spaceId: string;
  departments: Department[];
  tasks: Task[];
  today?: string;
  onOpen: (taskId: string) => void;
}) {
  const columns = useMemo(
    () => buildColumns(tasks, departments),
    [tasks, departments],
  );
  const tasksById = useMemo(
    () => new Map(tasks.map((t) => [t.id, t])),
    [tasks],
  );
  const serverLayout = useMemo(() => layoutOf(columns), [columns]);
  const [dragLayout, setDragLayout] = useState<Layout | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [fromColumn, setFromColumn] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [refocusMenu, setRefocusMenu] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const layout = dragLayout ?? serverLayout;

  const drop = useBoardDrop(spaceId);
  const move = useMoveTask();
  // The sidebar space row under the pointer (desktop), lit while dragging.
  const sidebarTarget = useRef<HTMLElement | null>(null);
  // For the screen-reader line after a drop on the sidebar.
  const droppedOnSpace = useRef<string | null>(null);
  // The real pointer: dnd-kit's delta also counts auto-scroll, so start + delta
  // drifts once the board or page scrolls during the drag.
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const stopTracking = useRef<(() => void) | null>(null);
  const [overSidebar, setOverSidebar] = useState(false);
  // Where the card was grabbed: it shrinks around that point over the sidebar.
  const [grab, setGrab] = useState<{ x: number; y: number } | null>(null);
  const setSidebarTarget = (el: HTMLElement | null) => {
    if (sidebarTarget.current === el) return;
    setOverSidebar(!!el);
    sidebarTarget.current?.removeAttribute("data-drop-over");
    el?.setAttribute("data-drop-over", "true");
    sidebarTarget.current = el;
  };
  // Left mid-drag (e.g. a shortcut to another page): unlight the row, stop tracking.
  useEffect(
    () => () => {
      stopTracking.current?.();
      sidebarTarget.current?.removeAttribute("data-drop-over");
    },
    [],
  );
  const rename = useRenameDepartment(spaceId);
  const remove = useDeleteDepartment();
  const reorderDepartments = useReorderDepartments(spaceId);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Phone: a short press on the handle starts the drag, so scrolling still works.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    haptic(8);
    droppedOnSpace.current = null;
    pointer.current = pointerOf(activatorEvent, { x: 0, y: 0 });
    const rect = active.rect.current.initial;
    setGrab(
      pointer.current && rect
        ? { x: pointer.current.x - rect.left, y: pointer.current.y - rect.top }
        : null,
    );
    const track = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
    };
    // Capture on window: runs before dnd-kit's own move handler.
    window.addEventListener("pointermove", track, { capture: true });
    stopTracking.current = () =>
      window.removeEventListener("pointermove", track, { capture: true });
    setActiveId(String(active.id));
    setFromColumn(findColumn(serverLayout, String(active.id)) ?? null);
    setDragLayout(serverLayout);
  };
  const onDragMove = ({ activatorEvent, delta }: DragMoveEvent) => {
    const point = pointer.current ?? pointerOf(activatorEvent, delta);
    setSidebarTarget(point ? spaceDropAt(point, spaceId) : null);
  };
  const onDragOver = ({ active, over }: DragOverEvent) => {
    // Over the sidebar: leave the columns as they are.
    if (!over || sidebarTarget.current) return;
    setDragLayout((l) =>
      moveInLayout(l ?? serverLayout, String(active.id), String(over.id)),
    );
  };
  const reset = () => {
    stopTracking.current?.();
    stopTracking.current = null;
    pointer.current = null;
    setSidebarTarget(null);
    setActiveId(null);
    setFromColumn(null);
    setDragLayout(null);
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = String(active.id);
    const space = sidebarTarget.current;
    if (space) {
      const task = tasksById.get(id);
      const to = { spaceId: space.dataset.spaceDrop!, departmentId: null };
      const name = space.dataset.spaceName ?? "space";
      droppedOnSpace.current = name;
      reset();
      if (!task) return;
      const from = { spaceId, departmentId: task.department_id };
      move.mutate(
        { taskId: id, to },
        {
          onSuccess: () =>
            toast.success(
              movedLabel({ space: name, department: null }, false),
              {
                action: {
                  label: "Undo",
                  onClick: () => move.mutate({ taskId: id, to: from }),
                },
              },
            ),
        },
      );
      return;
    }
    // Let go outside every column: cancel, even if it crossed one on the way.
    const final =
      over && dragLayout ? moveInLayout(dragLayout, id, String(over.id)) : null;
    const to = final ? findColumn(final, id) : undefined;
    if (final && to && fromColumn) {
      const unchanged =
        to === fromColumn && final[to].join() === serverLayout[to].join();
      if (!unchanged) {
        const target = departmentOf(to);
        drop({
          taskId: id,
          fromDepartment: departmentOf(fromColumn),
          toDepartment: target,
          // Only ids the server has in that group (a task whose department was
          // just deleted may sit in "No department" before the refetch).
          ids: final[to].filter(
            (t) => t === id || tasksById.get(t)?.department_id === target,
          ),
          optimistic: applyLayout(tasks, final),
        });
      }
    }
    reset();
  };

  const titleOf = (id: UniqueIdentifier) =>
    tasksById.get(String(id))?.title ?? "task";
  const columnName = (id: UniqueIdentifier | undefined) => {
    if (id === undefined) return "no column";
    const key =
      (dragLayout && findColumn(dragLayout, String(id))) ?? String(id);
    const column = columns.find((c) => c.key === key);
    return column?.department?.name ?? (column ? "No department" : titleOf(id));
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${titleOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${titleOf(active.id)} is over ${columnName(over.id)}.`
        : undefined,
    onDragEnd: ({ active, over }) => {
      // Dropped on a sidebar space ("over" is still the nearest column then).
      const space =
        droppedOnSpace.current ?? sidebarTarget.current?.dataset.spaceName;
      if (space) return `${titleOf(active.id)} moved to ${space}.`;
      return over
        ? `${titleOf(active.id)} dropped in ${columnName(over.id)}.`
        : `${titleOf(active.id)} put back.`;
    },
    onDragCancel: ({ active }) => `Moving ${titleOf(active.id)} cancelled.`,
  };

  const sortedDepartments = columns.flatMap((c) =>
    c.department ? [c.department] : [],
  );
  const moveDepartment = (index: number, delta: -1 | 1) => {
    const ids = sortedDepartments.map((d) => d.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved);
    reorderDepartments.mutate(ids);
  };

  const activeTask = activeId ? tasksById.get(activeId) : undefined;
  const reduceMotion = useReducedMotion();
  const { openQuickAdd } = useShell();

  if (tasks.length === 0 && departments.length === 0) {
    return (
      <div className="flex flex-col gap-3 lg:max-w-md">
        <EmptyState
          icon={ListTodo}
          title="No tasks yet"
          hint="Add a task, or a department to group them (e.g. Events, Partnerships)."
          action={
            <Button onClick={() => openQuickAdd("task", spaceId)}>
              <Plus /> Add task
            </Button>
          }
        />
        <AddDepartment spaceId={spaceId} />
      </div>
    );
  }

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={reset}
        onDragMove={onDragMove}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "To move a task, press space or enter on its handle, use the arrow keys, then press space or enter again. Escape cancels.",
          },
        }}
      >
        <div className="flex flex-col gap-3 lg:-mx-8 lg:flex-row lg:items-start lg:overflow-x-auto lg:px-8 lg:pb-4">
          {columns.map((column) => {
            const deptIndex = column.department
              ? sortedDepartments.indexOf(column.department)
              : -1;
            return (
              <BoardColumn
                key={column.key}
                column={column}
                ids={layout[column.key] ?? []}
                tasksById={tasksById}
                spaceId={spaceId}
                today={today}
                onOpen={onOpen}
                only={sortedDepartments.length === 0}
                renaming={renaming === column.key}
                onRenamed={(name) => {
                  setRenaming(null);
                  setRefocusMenu(column.key);
                  if (name && column.department)
                    rename.mutate({ id: column.department.id, name });
                }}
                menu={
                  column.department && (
                    <ColumnMenu
                      department={column.department}
                      isFirst={deptIndex === 0}
                      isLast={deptIndex === sortedDepartments.length - 1}
                      onRename={() => setRenaming(column.key)}
                      focusOnMount={
                        refocusMenu === column.key
                          ? () => setRefocusMenu(null)
                          : undefined
                      }
                      onMove={(delta) => moveDepartment(deptIndex, delta)}
                      onDelete={() => setDeleting(column.department)}
                    />
                  )
                }
              />
            );
          })}
          <AddDepartment spaceId={spaceId} />
        </div>
        <DragOverlay dropAnimation={reduceMotion ? null : undefined}>
          {activeTask && (
            // Over a sidebar space: small and see-through, so the lit row shows.
            <div
              style={
                grab
                  ? { transformOrigin: `${grab.x}px ${grab.y}px` }
                  : undefined
              }
              className={cn(
                "motion-safe:transition-[scale,opacity] motion-safe:duration-150",
                overSidebar && "scale-50 opacity-70",
              )}
            >
              <TaskCard
                task={activeTask}
                today={today}
                onOpen={() => {}}
                dragging
              />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description={
          <>
            The department is removed. Its tasks are kept and move to{" "}
            <b>No department</b>.
          </>
        }
        pending={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success("Department deleted");
              setDeleting(null);
            },
          })
        }
      />
    </>
  );
}

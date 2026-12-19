"use client";

import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { ListTodo, Plus } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useShell } from "@/components/shell/shell-context";
import { EmptyState } from "@/components/states";
import { TaskCard } from "@/components/task-card";
import { Button } from "@/components/ui/button";
import {
  useDeleteDepartment,
  useRenameDepartment,
  useReorderDepartments,
} from "@/features/spaces/api";
import { useBoardDrop, useMoveTask } from "@/features/tasks/api";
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
  type Layout,
} from "@/lib/board";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

import { AddDepartment } from "./add-department";
import { BoardColumn, ColumnMenu } from "./board-column";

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

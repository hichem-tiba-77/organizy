import type { Department, Task } from "@/lib/api";

/** Column key: a department id, or "none" for "No department". */
export type ColumnKey = string;
export const NO_DEPARTMENT = "none";

export const columnKey = (departmentId: string | null): ColumnKey =>
  departmentId ?? NO_DEPARTMENT;
export const departmentOf = (key: ColumnKey): string | null =>
  key === NO_DEPARTMENT ? null : key;

export type Column = {
  key: ColumnKey;
  department: Department | null;
  /** Open (not done) tasks, in position order: the draggable part. */
  open: Task[];
  done: Task[];
};

/**
 * Departments in order, then "No department". Recurring templates are left out
 * (they have their own strip); done tasks sit apart at the bottom of each column.
 */
export function buildColumns(
  tasks: Task[],
  departments: Department[],
): Column[] {
  const sorted = [...departments].sort((a, b) => a.position - b.position);
  const columns: Column[] = [
    ...sorted.map((d) => ({ key: d.id, department: d, open: [], done: [] })),
    { key: NO_DEPARTMENT, department: null, open: [], done: [] },
  ];
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const ordered = [...tasks].sort((a, b) => a.position - b.position);
  for (const task of ordered) {
    if (task.is_recurring) continue;
    const column =
      byKey.get(columnKey(task.department_id)) ?? byKey.get(NO_DEPARTMENT)!;
    (task.status === "done" ? column.done : column.open).push(task);
  }
  return columns;
}

export type Layout = Record<ColumnKey, string[]>;

export const layoutOf = (columns: Column[]): Layout =>
  Object.fromEntries(columns.map((c) => [c.key, c.open.map((t) => t.id)]));

export function findColumn(layout: Layout, id: string): ColumnKey | undefined {
  if (id in layout) return id; // dropped on an empty column itself
  return Object.keys(layout).find((key) => layout[key].includes(id));
}

/**
 * Move `activeId` next to `overId` (a task or a column key), as dnd-kit reports
 * while dragging. Returns the same layout when nothing changes.
 */
export function moveInLayout(
  layout: Layout,
  activeId: string,
  overId: string,
): Layout {
  const from = findColumn(layout, activeId);
  const to = findColumn(layout, overId);
  if (!from || !to) return layout;
  const source = layout[from].filter((id) => id !== activeId);
  if (from === to) {
    const oldIndex = layout[from].indexOf(activeId);
    const newIndex =
      overId === to ? layout[to].length - 1 : layout[to].indexOf(overId);
    if (oldIndex === newIndex || newIndex < 0) return layout;
    const next = [...source];
    next.splice(newIndex, 0, activeId);
    return { ...layout, [from]: next };
  }
  const target = [...layout[to]];
  const index =
    overId === to ? target.length : Math.max(0, target.indexOf(overId));
  target.splice(index, 0, activeId);
  return { ...layout, [from]: source, [to]: target };
}

/** The task list after a drop: department changed and positions rewritten per column. */
export function applyLayout(tasks: Task[], layout: Layout): Task[] {
  const place = new Map<
    string,
    { department: string | null; position: number }
  >();
  for (const [key, ids] of Object.entries(layout)) {
    ids.forEach((id, position) =>
      place.set(id, { department: departmentOf(key), position }),
    );
  }
  return tasks.map((t) => {
    const p = place.get(t.id);
    return p ? { ...t, department_id: p.department, position: p.position } : t;
  });
}

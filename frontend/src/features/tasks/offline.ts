// What the screens show for a change that waits in the outbox (decision 41).
// Online, the server's answer updates every view; offline there is none, so the
// same change is copied by hand to the views that show it. These are stand-ins
// until the sync: progress is never guessed, and the server's answer replaces
// everything.
import type { QueryClient } from "@tanstack/react-query";

import type {
  Agenda,
  Dashboard,
  DueItem,
  Pin,
  Step,
  StepMutation,
  Task,
  TaskDetail,
} from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

type S = components["schemas"];

const now = () => new Date().toISOString();

export function localTask(
  id: string,
  body: S["TaskCreate"],
  personIds: string[] = [],
): TaskDetail {
  return {
    id,
    space_id: body.space_id,
    department_id: body.department_id ?? null,
    title: body.title,
    description: body.description ?? null,
    due_date: body.due_date ?? null,
    priority: body.priority ?? "medium",
    status: body.status ?? "todo",
    progress: 0,
    completed_at: null,
    waiting_on_person_id: body.waiting_on_person_id ?? null,
    waiting_on_text: body.waiting_on_text ?? null,
    nudge_on: body.nudge_on ?? null,
    is_recurring: false,
    recurrence: null,
    source_idea_id: null,
    person_ids: personIds,
    position: Number.MAX_SAFE_INTEGER,
    steps_total: 0,
    steps_done: 0,
    created_at: now(),
    updated_at: now(),
    steps: [],
  };
}

export function localStep(
  id: string,
  taskId: string,
  body: S["StepCreate"],
): Step {
  return {
    id,
    task_id: taskId,
    title: body.title,
    weight: body.weight ?? 1,
    due_date: body.due_date ?? null,
    done: body.done ?? false,
    done_at: null,
    position: Number.MAX_SAFE_INTEGER,
  };
}

/** The task as cached: its open panel, else a row of a board. */
export function cachedTask(
  queryClient: QueryClient,
  id: string,
): TaskDetail | Task | undefined {
  return (
    queryClient.getQueryData<TaskDetail>(qk.task(id)) ??
    queryClient
      .getQueriesData<Task[]>({ queryKey: qk.tasksAll })
      .flatMap(([, list]) => list ?? [])
      .find((t) => t.id === id)
  );
}

/** A step answer built from the cache, or null when its task isn't cached. */
export function cachedStepResult(
  queryClient: QueryClient,
  taskId: string,
  step: Step,
): StepMutation | null {
  const task = cachedTask(queryClient, taskId);
  if (!task) return null;
  const { steps: _steps, ...row } = { steps: [], ...task };
  void _steps;
  return { step, task: row };
}

function eachAgenda(queryClient: QueryClient, change: (a: Agenda) => Agenda) {
  queryClient.setQueriesData<Agenda>({ queryKey: qk.agendaAll }, (a) =>
    a ? change(a) : a,
  );
}

function eachDashboard(
  queryClient: QueryClient,
  change: (d: Dashboard, spaceId: string | null) => Dashboard,
) {
  for (const [key, d] of queryClient.getQueriesData<Dashboard>({
    queryKey: qk.dashboardAll,
  }))
    if (d)
      queryClient.setQueryData(
        key,
        change(d, key[1] === "all" ? null : String(key[1])),
      );
}

const recount = (d: Dashboard): Dashboard => ({
  ...d,
  focus: {
    ...d.focus,
    overdue: d.overdue.length,
    today: d.due_today.length,
  },
});

/** A new task: its panel, its space's board, and Home when it is due today. */
export function showNewTask(queryClient: QueryClient, task: TaskDetail) {
  queryClient.setQueryData(qk.task(task.id), task);
  queryClient.setQueryData<Task[]>(
    qk.tasks({ space_id: task.space_id }),
    (list) => list && [...list.filter((t) => t.id !== task.id), task],
  );
  eachDashboard(queryClient, (d, spaceId) => {
    if (spaceId && spaceId !== task.space_id) return d;
    if (task.due_date !== d.today) return d;
    const item: DueItem = {
      kind: "task",
      task_id: task.id,
      step_id: null,
      title: task.title,
      task_title: null,
      due_date: task.due_date,
      space_id: task.space_id,
      priority: task.priority,
      status: task.status,
      progress: 0,
    };
    return recount({ ...d, due_today: [...d.due_today, item] });
  });
}

/** Done or open again: the panel, boards, its pins, and off Home when done. */
export function showTaskStatus(
  queryClient: QueryClient,
  id: string,
  status: Task["status"],
) {
  const set = <T extends Task>(t: T): T => ({ ...t, status });
  queryClient.setQueryData<TaskDetail>(qk.task(id), (t) => t && set(t));
  queryClient.setQueriesData<Task[]>({ queryKey: qk.tasksAll }, (list) =>
    list?.map((t) => (t.id === id ? set(t) : t)),
  );
  const done = status === "done";
  eachAgenda(queryClient, (a) => ({
    ...a,
    pins: a.pins.map((p) =>
      p.kind === "task" && p.task_id === id ? { ...p, done } : p,
    ),
    suggestions: done
      ? a.suggestions.filter((t) => t.id !== id)
      : a.suggestions,
  }));
  if (!done) return;
  const keep = (list: DueItem[]) => list.filter((x) => x.task_id !== id);
  eachDashboard(queryClient, (d) =>
    recount({
      ...d,
      overdue: keep(d.overdue),
      due_today: keep(d.due_today),
      this_week: keep(d.this_week),
      active: d.active.filter((t) => t.id !== id),
      important: d.important.filter((t) => t.id !== id),
      waiting: d.waiting.filter((t) => t.task_id !== id),
    }),
  );
}

/** What a reopened task shows until the server says (decision 8 is its rule). */
export const reopenedStatus = (task?: Task): Task["status"] =>
  task && task.steps_done > 0 ? "in_progress" : "todo";

/** A step checked or unchecked: its task's panel, its pins, and Home. */
export function showStepDone(
  queryClient: QueryClient,
  stepId: string,
  done: boolean,
) {
  for (const [key, t] of queryClient.getQueriesData<TaskDetail>({
    queryKey: qk.taskAll,
  })) {
    if (!t?.steps.some((s) => s.id === stepId)) continue;
    const steps = t.steps.map((s) => (s.id === stepId ? { ...s, done } : s));
    const steps_done = steps.filter((s) => s.done).length;
    queryClient.setQueryData<TaskDetail>(key, { ...t, steps, steps_done });
    queryClient.setQueriesData<Task[]>({ queryKey: qk.tasksAll }, (list) =>
      list?.map((row) => (row.id === t.id ? { ...row, steps_done } : row)),
    );
  }
  eachAgenda(queryClient, (a) => ({
    ...a,
    pins: a.pins.map((p) => (p.step_id === stepId ? { ...p, done } : p)),
  }));
  if (!done) return;
  const keep = (list: DueItem[]) => list.filter((x) => x.step_id !== stepId);
  eachDashboard(queryClient, (d) =>
    recount({
      ...d,
      overdue: keep(d.overdue),
      due_today: keep(d.due_today),
      this_week: keep(d.this_week),
    }),
  );
}

/** A pin checked: the same as checking its step or completing its task. */
export function showPinDone(
  queryClient: QueryClient,
  pinId: string,
  done: boolean,
) {
  const pin = queryClient
    .getQueriesData<Agenda>({ queryKey: qk.agendaAll })
    .flatMap(([, a]) => a?.pins ?? [])
    .find((p) => p.id === pinId);
  if (!pin) return;
  if (pin.step_id) showStepDone(queryClient, pin.step_id, done);
  else
    showTaskStatus(
      queryClient,
      pin.task_id,
      done ? "done" : reopenedStatus(cachedTask(queryClient, pin.task_id)),
    );
}

/** The pin that day already has for the same task or step. */
export const cachedPin = (queryClient: QueryClient, body: S["PinCreate"]) =>
  queryClient
    .getQueryData<Agenda>(qk.agenda(body.date))
    ?.pins.find((p) =>
      body.step_id
        ? p.step_id === body.step_id
        : !p.step_id && p.task_id === body.task_id,
    );

export function localPin(
  queryClient: QueryClient,
  id: string,
  body: S["PinCreate"],
): Pin {
  const parent = body.step_id
    ? queryClient
        .getQueriesData<TaskDetail>({ queryKey: qk.taskAll })
        .map(([, t]) => t)
        .find((t) => t?.steps.some((s) => s.id === body.step_id))
    : undefined;
  const step = parent?.steps.find((s) => s.id === body.step_id);
  const task =
    parent ??
    (body.task_id ? cachedTask(queryClient, body.task_id) : undefined);
  return {
    id,
    date: body.date,
    position: Number.MAX_SAFE_INTEGER,
    kind: body.step_id ? "step" : "task",
    task_id: task?.id ?? body.task_id ?? "",
    step_id: body.step_id ?? null,
    title: step?.title ?? task?.title ?? "Pinned task",
    task_title: step ? (task?.title ?? null) : null,
    space_id: task?.space_id ?? "",
    space_archived: false,
    done: step ? step.done : task?.status === "done",
    priority: task?.priority ?? "medium",
    open_steps: step || !task ? 0 : task.steps_total - task.steps_done,
  };
}

/** A task moved to another space leaves its old board for the new one. */
export function showTaskMoved(queryClient: QueryClient, id: string) {
  const task = cachedTask(queryClient, id);
  if (!task) return;
  const { steps: _steps, ...row } = { steps: [], ...task };
  void _steps;
  for (const [key, list] of queryClient.getQueriesData<Task[]>({
    queryKey: qk.tasksAll,
  })) {
    const { space_id, ...other } = (key[1] ?? {}) as { space_id?: string };
    if (!list || !space_id || Object.keys(other).length > 0) continue;
    const rest = list.filter((t) => t.id !== id);
    if (space_id === row.space_id) {
      if (rest.length === list.length)
        queryClient.setQueryData(key, [...list, row]);
    } else if (rest.length < list.length) queryClient.setQueryData(key, rest);
  }
}

/** New title, priority or due date: also on Home and on its pins. */
export function showTaskFields(queryClient: QueryClient, id: string) {
  const task = cachedTask(queryClient, id);
  if (!task) return;
  const { title, priority, status } = task;
  const due = (x: DueItem): DueItem => {
    if (x.task_id !== id) return x;
    return x.kind === "task"
      ? { ...x, title, priority, status }
      : { ...x, task_title: title };
  };
  const row = (t: Task): Task =>
    t.id === id ? { ...t, title, priority, status } : t;
  const pin = (p: Pin): Pin => {
    if (p.task_id !== id) return p;
    return p.kind === "task"
      ? { ...p, title, priority }
      : { ...p, task_title: title };
  };
  eachDashboard(queryClient, (d) => ({
    ...d,
    overdue: d.overdue.map(due),
    due_today: d.due_today.map(due),
    this_week: d.this_week.map(due),
    active: d.active.map(row),
    important: d.important.map(row),
    waiting: d.waiting.map((w) => (w.task_id === id ? { ...w, title } : w)),
    today_preview: d.today_preview && {
      ...d.today_preview,
      pins: d.today_preview.pins.map(pin),
    },
  }));
  eachAgenda(queryClient, (a) => ({
    ...a,
    pins: a.pins.map(pin),
    suggestions: a.suggestions.map(row),
  }));
}

/**
 * Made repeating: no due date any more, so it leaves Home's lists and Today's
 * suggestions. Ticking it there would complete the whole routine. Its days come
 * with the sync.
 */
export function showTaskRepeats(queryClient: QueryClient, id: string) {
  const keep = (list: DueItem[]) =>
    list.filter((x) => x.kind !== "task" || x.task_id !== id);
  eachDashboard(queryClient, (d) =>
    recount({
      ...d,
      overdue: keep(d.overdue),
      due_today: keep(d.due_today),
      this_week: keep(d.this_week),
      active: d.active.filter((t) => t.id !== id),
      important: d.important.filter((t) => t.id !== id),
    }),
  );
  eachAgenda(queryClient, (a) => ({
    ...a,
    suggestions: a.suggestions.filter((t) => t.id !== id),
  }));
}

/** A routine checked for a day: also in Home's preview of today. */
export function showOccurrence(
  queryClient: QueryClient,
  taskId: string,
  date: string,
  done: boolean,
) {
  eachDashboard(queryClient, (d) => ({
    ...d,
    today_preview: d.today_preview && {
      ...d.today_preview,
      routine: d.today_preview.routine.map((r) =>
        r.task_id === taskId && r.date === date ? { ...r, done } : r,
      ),
    },
  }));
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

vi.mock("@/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/api")>()),
  api: {
    GET: vi.fn(),
    POST: vi.fn(),
    PATCH: vi.fn(),
    PUT: vi.fn(),
    DELETE: vi.fn(),
  },
}));

import {
  api,
  ApiError,
  type Step,
  type StepMutation,
  type Task,
  type TaskDetail,
} from "@/lib/api";
import { qk } from "@/lib/query";

import { toast } from "sonner";

import {
  useAddStep,
  useCreateTask,
  useSetStepDone,
  useUpdateTask,
} from "./api";

// --- Fixtures (fake data only) ------------------------------------------------

const step = (over: Partial<Step>): Step => ({
  id: "st1",
  task_id: "t1",
  title: "Book the room",
  weight: 2,
  done: false,
  done_at: null,
  due_date: null,
  position: 0,
  ...over,
});

const task = (over: Partial<Task>): Task => ({
  id: "t1",
  space_id: "s1",
  department_id: null,
  title: "Plan the poster session",
  description: null,
  due_date: "2026-12-15",
  priority: "medium",
  status: "in_progress",
  progress: 50,
  completed_at: null,
  waiting_on_person_id: null,
  waiting_on_text: null,
  nudge_on: null,
  is_recurring: false,
  recurrence: null,
  source_idea_id: null,
  person_ids: [],
  position: 0,
  steps_total: 2,
  steps_done: 1,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
  ...over,
});

const T1_STEPS = [
  step({ id: "st1", title: "Book the room", weight: 2, done: true }),
  step({ id: "st2", title: "Print the flyers", weight: 2, position: 1 }),
];
const t1: Task = task({});
const t1Detail: TaskDetail = { ...t1, steps: T1_STEPS };
const t2: Task = task({
  id: "t2",
  title: "Draft the newsletter",
  status: "waiting",
  progress: 0,
  waiting_on_text: "Example Printing Co",
  nudge_on: "2026-12-12",
  steps_total: 0,
  steps_done: 0,
  position: 1,
});
const t2Detail: TaskDetail = { ...t2, steps: [] };

const BOARD = qk.tasks({ space_id: "s1" });
const DUE_SOON = qk.tasks({ due: "week" });

// --- Network control ------------------------------------------------------------

type Reply = { data?: unknown; error?: unknown; response: Response };

/** A request that stays in flight until the test answers it. */
function hold(method: "PATCH" | "POST") {
  let answer!: (r: Reply) => void;
  const promise = new Promise<Reply>((r) => (answer = r));
  vi.mocked(api[method]).mockReturnValueOnce(promise as never);
  return {
    ok: (data: unknown) =>
      act(async () => answer({ data, response: new Response(null) })),
    fail: () =>
      act(async () =>
        answer({
          error: { detail: "Server exploded" },
          response: new Response(null, { status: 500 }),
        }),
      ),
  };
}

let qc: QueryClient;

function setup<T>(hook: () => T) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  return renderHook(hook, { wrapper }).result;
}

const detail = (id: string) => qc.getQueryData<TaskDetail>(qk.task(id));
const inList = (key: readonly unknown[], id: string) =>
  qc.getQueryData<Task[]>(key)?.find((t) => t.id === id);
const invalidated = (key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  qc.setQueryData(qk.task("t1"), t1Detail);
  qc.setQueryData(qk.task("t2"), t2Detail);
  qc.setQueryData(BOARD, [t1, t2]);
  qc.setQueryData(DUE_SOON, [t1]);
  qc.setQueryData(qk.dashboard(), { focus: { overdue: 0 } });
});

// --- Step check -----------------------------------------------------------------

describe("useSetStepDone", () => {
  it("ticks the step in the open task before the server answers, leaving progress to the server", async () => {
    hold("PATCH");
    const hook = setup(() => useSetStepDone());

    act(() => hook.current.mutate({ stepId: "st2", done: true, taskId: "t1" }));

    await waitFor(() =>
      expect(detail("t1")?.steps.find((s) => s.id === "st2")?.done).toBe(true),
    );
    expect(detail("t1")?.steps_done).toBe(2);
    expect(detail("t1")?.progress).toBe(50); // never computed client-side
    expect(api.PATCH).toHaveBeenCalledWith("/api/steps/{step_id}", {
      params: { path: { step_id: "st2" } },
      body: { done: true },
    });
  });

  it("stores the server's progress and auto-done status in the detail and every list", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useSetStepDone());
    act(() => hook.current.mutate({ stepId: "st2", done: true, taskId: "t1" }));
    await waitFor(() => expect(detail("t1")?.steps_done).toBe(2));

    const answer: StepMutation = {
      step: { ...T1_STEPS[1], done: true, done_at: "2026-12-10T10:00:00Z" },
      task: task({
        status: "done",
        progress: 100,
        steps_done: 2,
        completed_at: "2026-12-10T10:00:00Z",
      }),
    };
    await req.ok(answer);

    expect(detail("t1")).toMatchObject({ status: "done", progress: 100 });
    expect(detail("t1")?.steps[1].done_at).toBe("2026-12-10T10:00:00Z");
    for (const key of [BOARD, DUE_SOON]) {
      expect(inList(key, "t1")).toMatchObject({
        status: "done",
        progress: 100,
      });
    }
    expect(inList(BOARD, "t2")).toEqual(t2);
  });

  it("a failed check puts the task back exactly as it was", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useSetStepDone());
    act(() => hook.current.mutate({ stepId: "st2", done: true, taskId: "t1" }));
    await waitFor(() => expect(detail("t1")?.steps_done).toBe(2));

    await req.fail();

    await waitFor(() => expect(hook.current.error).toBeInstanceOf(ApiError));
    expect(detail("t1")).toEqual(t1Detail);
    expect(qc.getQueryData(BOARD)).toEqual([t1, t2]);
    expect(qc.getQueryData(DUE_SOON)).toEqual([t1]);
  });
});

// --- Field edit -----------------------------------------------------------------

describe("useUpdateTask", () => {
  it("shows an edit in the detail and every list before the server answers", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateTask("t1"));

    act(() => hook.current.mutate({ title: "Plan the poster night" }));

    await waitFor(() =>
      expect(detail("t1")?.title).toBe("Plan the poster night"),
    );
    expect(inList(BOARD, "t1")?.title).toBe("Plan the poster night");
    expect(inList(DUE_SOON, "t1")?.title).toBe("Plan the poster night");
    expect(inList(BOARD, "t2")).toEqual(t2);
  });

  it("leaving waiting clears the waiting fields at once (decision 7)", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateTask("t2"));

    act(() => hook.current.mutate({ status: "todo" }));

    await waitFor(() => expect(detail("t2")?.status).toBe("todo"));
    for (const t of [detail("t2"), inList(BOARD, "t2")]) {
      expect(t).toMatchObject({
        waiting_on_person_id: null,
        waiting_on_text: null,
        nudge_on: null,
      });
    }
  });

  it("a failed edit keeps a concurrent edit to another task", async () => {
    const first = hold("PATCH");
    hold("PATCH"); // the second edit stays in flight
    const hook = setup(() => ({
      one: useUpdateTask("t1"),
      two: useUpdateTask("t2"),
    }));
    act(() => hook.current.one.mutate({ title: "Plan the poster night" }));
    act(() =>
      hook.current.two.mutate({ title: "Draft the winter newsletter" }),
    );
    await waitFor(() =>
      expect(inList(BOARD, "t2")?.title).toBe("Draft the winter newsletter"),
    );

    await first.fail();

    await waitFor(() => expect(hook.current.one.isError).toBe(true));
    expect(detail("t2")?.title).toBe("Draft the winter newsletter");
    expect(inList(BOARD, "t2")?.title).toBe("Draft the winter newsletter");
  });

  it("a failed edit rolls back only its own task, not one saved meanwhile", async () => {
    const first = hold("PATCH"); // edit A on t1: stays in flight, then fails
    const second = hold("PATCH"); // edit B on t2: succeeds while A is in flight
    const hook = setup(() => ({
      one: useUpdateTask("t1"),
      two: useUpdateTask("t2"),
    }));
    act(() => hook.current.one.mutate({ title: "Plan the poster night" }));
    act(() =>
      hook.current.two.mutate({ title: "Draft the winter newsletter" }),
    );
    await waitFor(() =>
      expect(inList(BOARD, "t2")?.title).toBe("Draft the winter newsletter"),
    );
    await second.ok({ ...t2, title: "Draft the winter newsletter" });
    await waitFor(() => expect(hook.current.two.isSuccess).toBe(true));

    await first.fail();

    await waitFor(() => expect(hook.current.one.isError).toBe(true));
    // B was saved by the server: A's rollback must not undo it on the board.
    expect(inList(BOARD, "t2")?.title).toBe("Draft the winter newsletter");
    expect(detail("t2")?.title).toBe("Draft the winter newsletter");
    // A itself is rolled back everywhere.
    expect(inList(BOARD, "t1")?.title).toBe(t1.title);
    expect(inList(DUE_SOON, "t1")?.title).toBe(t1.title);
    expect(detail("t1")?.title).toBe(t1.title);
  });
});

// --- Rollback of one write among several (same task) ---------------------------

describe("rollback while other writes to the same task are in flight", () => {
  it("a failed edit keeps a later edit to the same field", async () => {
    const first = hold("PATCH");
    hold("PATCH"); // the later edit stays in flight
    const hook = setup(() => ({
      a: useUpdateTask("t1"),
      b: useUpdateTask("t1"),
    }));
    act(() => hook.current.a.mutate({ priority: "low" }));
    act(() => hook.current.b.mutate({ priority: "high" }));
    await waitFor(() => expect(detail("t1")?.priority).toBe("high"));

    await first.fail();

    await waitFor(() => expect(hook.current.a.isError).toBe(true));
    expect(detail("t1")?.priority).toBe("high");
    expect(inList(BOARD, "t1")?.priority).toBe("high");
  });

  it("a failed check keeps a step that was saved meanwhile", async () => {
    const check = hold("PATCH");
    const add = hold("POST");
    const hook = setup(() => ({
      check: useSetStepDone(),
      add: useAddStep("t1"),
    }));
    act(() =>
      hook.current.check.mutate({ stepId: "st2", done: true, taskId: "t1" }),
    );
    act(() => hook.current.add.mutate({ title: "Book the projector" }));
    await waitFor(() => expect(detail("t1")?.steps).toHaveLength(3));
    const saved = step({ id: "st3", title: "Book the projector", position: 2 });
    await add.ok({ step: saved, task: { ...t1, steps_total: 3 } });
    await waitFor(() => expect(hook.current.add.isSuccess).toBe(true));

    await check.fail();

    await waitFor(() => expect(hook.current.check.isError).toBe(true));
    const steps = detail("t1")?.steps ?? [];
    expect(steps.map((s) => s.id)).toEqual(["st1", "st2", "st3"]);
    expect(steps.find((s) => s.id === "st2")?.done).toBe(false);
    expect(detail("t1")?.steps_done).toBe(1);
  });

  it("a failed add removes its placeholder even while another write runs", async () => {
    const add = hold("POST");
    hold("PATCH"); // an unrelated edit stays in flight
    const hook = setup(() => ({
      add: useAddStep("t1"),
      edit: useUpdateTask("t2"),
    }));
    act(() => hook.current.add.mutate({ title: "Order the snacks" }));
    act(() =>
      hook.current.edit.mutate({ title: "Draft the winter newsletter" }),
    );
    await waitFor(() => expect(detail("t1")?.steps).toHaveLength(3));

    await add.fail();

    await waitFor(() => expect(hook.current.add.isError).toBe(true));
    expect(detail("t1")?.steps.map((s) => s.id)).toEqual(["st1", "st2"]);
    expect(inList(BOARD, "t2")?.title).toBe("Draft the winter newsletter");
  });
});

// --- Refresh guard --------------------------------------------------------------

describe("invalidateTaskViews on settle", () => {
  it("a lone write refreshes every task view when it settles, even on error", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdateTask("t1"));
    act(() => hook.current.mutate({ priority: "high" }));
    await waitFor(() => expect(detail("t1")?.priority).toBe("high"));
    expect(invalidated(BOARD)).toBe(false);

    await req.fail();

    await waitFor(() => expect(invalidated(BOARD)).toBe(true));
    for (const key of [qk.task("t1"), qk.task("t2"), DUE_SOON, qk.dashboard()])
      expect(invalidated(key)).toBe(true);
  });

  it("waits for the last task write in flight before refreshing", async () => {
    const check = hold("PATCH");
    const edit = hold("PATCH");
    const hook = setup(() => ({
      step: useSetStepDone(),
      edit: useUpdateTask("t2"),
    }));
    act(() =>
      hook.current.step.mutate({ stepId: "st2", done: true, taskId: "t1" }),
    );
    act(() =>
      hook.current.edit.mutate({ title: "Draft the winter newsletter" }),
    );
    await waitFor(() =>
      expect(detail("t2")?.title).toBe("Draft the winter newsletter"),
    );

    await check.ok({
      step: { ...T1_STEPS[1], done: true },
      task: task({ status: "done", progress: 100, steps_done: 2 }),
    } satisfies StepMutation);
    await waitFor(() => expect(hook.current.step.isSuccess).toBe(true));

    // Another write is still in flight: no refresh yet.
    for (const key of [BOARD, qk.task("t1"), qk.dashboard()])
      expect(invalidated(key)).toBe(false);

    await edit.ok(task({ ...t2, title: "Draft the winter newsletter" }));

    await waitFor(() => expect(invalidated(BOARD)).toBe(true));
    for (const key of [qk.task("t1"), qk.task("t2"), DUE_SOON, qk.dashboard()])
      expect(invalidated(key)).toBe(true);
  });
});

describe("useCreateTask with people", () => {
  const created = { ...t1Detail, id: "t9", person_ids: [] };
  const linked = { ...created, person_ids: ["p1"] };
  const reply = (data: unknown) => ({ data, response: new Response(null) });

  it("creates, then links the people, and returns the linked task", async () => {
    vi.mocked(api.POST).mockResolvedValueOnce(reply(created) as never);
    vi.mocked(api.PUT).mockResolvedValueOnce(reply(linked) as never);
    const result = setup(() => useCreateTask());
    let out: unknown;
    await act(async () => {
      out = await result.current.mutateAsync({
        title: "Plan the poster session",
        space_id: "s1",
        person_ids: ["p1"],
      });
    });
    expect(vi.mocked(api.POST).mock.calls[0][1]).toEqual({
      body: {
        id: expect.any(String),
        title: "Plan the poster session",
        space_id: "s1",
      },
    });
    expect(vi.mocked(api.PUT).mock.calls[0][1]).toMatchObject({
      params: { path: { task_id: "t9" } },
      body: { person_ids: ["p1"] },
    });
    expect(out).toEqual(linked);
  });

  it("still succeeds with the created task when linking fails", async () => {
    vi.mocked(api.POST).mockResolvedValueOnce(reply(created) as never);
    vi.mocked(api.PUT).mockResolvedValueOnce({
      error: { detail: "Server exploded" },
      response: new Response(null, { status: 500 }),
    } as never);
    const result = setup(() => useCreateTask());
    let out: unknown;
    await act(async () => {
      out = await result.current.mutateAsync({
        title: "Plan the poster session",
        space_id: "s1",
        person_ids: ["p1"],
      });
    });
    // Resolved, not rejected: a retry would create the task twice.
    expect(out).toEqual(created);
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("skips the link call when nobody is named", async () => {
    vi.mocked(api.POST).mockResolvedValueOnce(reply(created) as never);
    const result = setup(() => useCreateTask());
    await act(async () => {
      await result.current.mutateAsync({ title: "Solo", space_id: "s1" });
    });
    expect(api.PUT).not.toHaveBeenCalled();
  });
});

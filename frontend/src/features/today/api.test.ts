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

import { api, type Agenda, type Pin, type Task } from "@/lib/api";
import { qk } from "@/lib/query";

import {
  useCarryOver,
  useCreatePin,
  useDeletePin,
  useMovePin,
  useReorderPins,
  useSetOccurrence,
  useSetPinDone,
} from "./api";

// --- Fixtures (fake data only; "today" is the server's 2026-12-10) -----------------

const DAY = "2026-12-10";
const NEXT = "2026-12-11";

const pin = (id: string, over: Partial<Pin> = {}): Pin => ({
  id,
  date: DAY,
  position: 0,
  kind: "task",
  task_id: `t-${id}`,
  step_id: null,
  title: `Pinned ${id}`,
  task_title: null,
  space_id: "s1",
  space_archived: false,
  done: false,
  priority: "medium",
  open_steps: 0,
  ...over,
});

const suggestion = { id: "t-due", title: "Send the minutes" } as Task;

const agenda = (date: string, over: Partial<Agenda> = {}): Agenda => ({
  date,
  is_today: date === DAY,
  events: [],
  birthdays: [],
  routine: [
    {
      task_id: "r1",
      title: "Study for the exam",
      space_id: "s1",
      date,
      done: false,
    },
  ],
  pins: [],
  suggestions: [],
  previous_day_unfinished: 0,
  ...over,
});

const today = agenda(DAY, {
  pins: [
    pin("a"),
    pin("b", { position: 1, done: true }),
    pin("c", { position: 2 }),
  ],
  suggestions: [suggestion],
});
const tomorrow = agenda(NEXT, { pins: [pin("d", { date: NEXT })] });

// --- Network control ------------------------------------------------------------

type Reply = { data?: unknown; error?: unknown; response: Response };
type Method = "PATCH" | "POST" | "PUT" | "DELETE";

/** A request that stays in flight until the test answers it. */
function hold(method: Method) {
  let answer!: (r: Reply) => void;
  const promise = new Promise<Reply>((r) => (answer = r));
  vi.mocked(api[method]).mockReturnValueOnce(promise as never);
  return {
    ok: (data: unknown) =>
      act(async () => answer({ data, response: new Response(null) })),
    fail: (status = 500) =>
      act(async () =>
        answer({
          error: { detail: "Server exploded" },
          response: new Response(null, { status }),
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

const day = (date = DAY) => qc.getQueryData<Agenda>(qk.agenda(date));
const pinIds = (date = DAY) => day(date)?.pins.map((p) => p.id);
const invalidated = (key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated ?? false;

const VIEWS = [qk.agenda(DAY), qk.tasks({}), qk.dashboard(), qk.overview(DAY)];

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  qc.setQueryData(qk.agenda(DAY), today);
  qc.setQueryData(qk.agenda(NEXT), tomorrow);
  qc.setQueryData(qk.tasks({}), []);
  qc.setQueryData(qk.dashboard(), {});
  qc.setQueryData(qk.overview(DAY), []);
});

// --- Checking ---------------------------------------------------------------------

describe("useSetPinDone", () => {
  it("ticks the pin before the server answers", async () => {
    hold("PATCH");
    const hook = setup(() => useSetPinDone(DAY));

    act(() => hook.current.mutate({ pinId: "a", done: true }));

    await waitFor(() => expect(day()?.pins[0].done).toBe(true));
    expect(day()?.pins.map((p) => p.done)).toEqual([true, true, false]);
    expect(api.PATCH).toHaveBeenCalledWith("/api/pins/{pin_id}", {
      params: { path: { pin_id: "a" } },
      body: { done: true },
    });
  });

  it("a lone failed check puts the day back and refreshes every task view", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useSetPinDone(DAY));
    act(() => hook.current.mutate({ pinId: "a", done: true }));
    await waitFor(() => expect(day()?.pins[0].done).toBe(true));
    for (const key of VIEWS) expect(invalidated(key)).toBe(false);

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.pins).toEqual(today.pins);
    for (const key of VIEWS) expect(invalidated(key)).toBe(true);
  });

  it("a failed check keeps another check in flight and waits for it to refresh", async () => {
    const first = hold("PATCH");
    const second = hold("PATCH");
    const hook = setup(() => ({
      a: useSetPinDone(DAY),
      b: useSetPinDone(DAY),
    }));
    act(() => hook.current.a.mutate({ pinId: "a", done: true }));
    act(() => hook.current.b.mutate({ pinId: "c", done: true }));
    await waitFor(() => expect(day()?.pins[2].done).toBe(true));

    await first.fail();

    await waitFor(() => expect(hook.current.a.isError).toBe(true));
    expect(day()?.pins[2].done).toBe(true);
    expect(invalidated(qk.agenda(DAY))).toBe(false);

    await second.ok(pin("c", { position: 2, done: true }));

    // The refresh after the last write brings the server's truth for both.
    await waitFor(() => expect(invalidated(qk.agenda(DAY))).toBe(true));
  });
});

describe("useSetOccurrence", () => {
  it("ticks the day's routine item at once and rolls it back on error", async () => {
    const req = hold("PUT");
    const hook = setup(() => useSetOccurrence(DAY));
    act(() => hook.current.mutate({ taskId: "r1", done: true }));

    await waitFor(() => expect(day()?.routine[0].done).toBe(true));
    expect(api.PUT).toHaveBeenCalledWith(
      "/api/tasks/{task_id}/occurrences/{on}",
      { params: { path: { task_id: "r1", on: DAY } }, body: { done: true } },
    );

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.routine[0].done).toBe(false);
    expect(day(NEXT)).toEqual(tomorrow);
  });
});

// --- Order and moves --------------------------------------------------------------

describe("useReorderPins", () => {
  it("shows the new order at once and restores the old one on error", async () => {
    const req = hold("PUT");
    const hook = setup(() => useReorderPins());
    act(() => hook.current.mutate({ date: DAY, ids: ["c", "a", "b"] }));

    await waitFor(() => expect(pinIds()).toEqual(["c", "a", "b"]));
    expect(day()?.pins.map((p) => p.position)).toEqual([0, 1, 2]);

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.pins).toEqual(today.pins);
  });
});

describe("useMovePin", () => {
  it("the pin leaves its day at once and lands on the new day when saved", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useMovePin());
    act(() => hook.current.mutate({ pinId: "a", from: DAY, to: NEXT }));

    await waitFor(() => expect(pinIds()).toEqual(["b", "c"]));
    expect(pinIds(NEXT)).toEqual(["d"]);

    await req.ok(pin("a", { date: NEXT, position: 1 }));

    await waitFor(() => expect(hook.current.isSuccess).toBe(true));
    expect(pinIds(NEXT)).toEqual(["d", "a"]);
    expect(invalidated(qk.agenda(NEXT))).toBe(true);
  });

  it("a refused move (already pinned there) puts the pin back", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useMovePin());
    act(() => hook.current.mutate({ pinId: "a", from: DAY, to: NEXT }));
    await waitFor(() => expect(pinIds()).toEqual(["b", "c"]));

    await req.fail(409);

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.pins).toEqual(today.pins);
    expect(pinIds(NEXT)).toEqual(["d"]);
  });
});

// --- Pin, unpin, carry over --------------------------------------------------------

describe("useCreatePin", () => {
  it("a pinned suggestion leaves the Due today tray at once; the pin joins the day when saved", async () => {
    const req = hold("POST");
    const hook = setup(() => useCreatePin());
    act(() => hook.current.mutate({ date: DAY, task_id: "t-due" }));

    await waitFor(() => expect(day()?.suggestions).toEqual([]));

    await req.ok(pin("e", { task_id: "t-due", position: 3 }));

    await waitFor(() => expect(hook.current.isSuccess).toBe(true));
    expect(pinIds()).toEqual(["a", "b", "c", "e"]);
  });

  it("a failed pin brings the suggestion back", async () => {
    const req = hold("POST");
    const hook = setup(() => useCreatePin());
    act(() => hook.current.mutate({ date: DAY, task_id: "t-due" }));
    await waitFor(() => expect(day()?.suggestions).toEqual([]));

    await req.fail(409);

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.suggestions).toEqual([suggestion]);
    expect(pinIds()).toEqual(["a", "b", "c"]);
  });
});

describe("useDeletePin", () => {
  it("unpins at once on the viewed day and puts it back on error", async () => {
    const req = hold("DELETE");
    const hook = setup(() => useDeletePin(DAY));
    act(() => hook.current.mutate("b"));

    await waitFor(() => expect(pinIds()).toEqual(["a", "c"]));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.pins).toEqual(today.pins);
  });
});

describe("useCarryOver", () => {
  it("unfinished pins leave the day at once, done ones stay; an error brings them back", async () => {
    const req = hold("POST");
    const hook = setup(() => useCarryOver());
    act(() => hook.current.mutate(DAY));

    await waitFor(() => expect(pinIds()).toEqual(["b"]));
    // Recurring occurrences never move.
    expect(day()?.routine).toEqual(today.routine);
    expect(api.POST).toHaveBeenCalledWith("/api/pins/carry-over", {
      body: { from_date: DAY },
    });

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(day()?.pins).toEqual(today.pins);
    for (const key of VIEWS) expect(invalidated(key)).toBe(true);
  });
});

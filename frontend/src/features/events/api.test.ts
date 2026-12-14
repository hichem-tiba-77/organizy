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

import { api, type Agenda, type EventItem } from "@/lib/api";
import { qk } from "@/lib/query";

import { useUpdateEvent } from "./api";

// --- Fixtures (fake data only; dates are fixed server dates) ------------------------

const DAY = "2026-12-10";
const NEXT = "2026-12-11";

const event = (id: string, over: Partial<EventItem> = {}): EventItem => ({
  id,
  title: `Event ${id}`,
  date: DAY,
  start_time: "10:00:00",
  end_time: null,
  location: null,
  notes: null,
  space_id: null,
  person_ids: [],
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
  ...over,
});

const standup = event("e1", { title: "Club standup", start_time: "09:00:00" });
const review = event("e2", { title: "Design review", start_time: "14:00:00" });

const agenda = (date: string, events: EventItem[]): Agenda => ({
  date,
  is_today: date === DAY,
  events,
  birthdays: [],
  routine: [],
  pins: [],
  suggestions: [],
  previous_day_unfinished: 0,
});

// --- Network control ------------------------------------------------------------

type Reply = { data?: unknown; error?: unknown; response: Response };

/** A request that stays in flight until the test answers it. */
function hold(method: "PATCH" | "PUT") {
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

const events = (date: string) =>
  qc.getQueryData<Agenda>(qk.agenda(date))?.events;
const titles = (date: string) => events(date)?.map((e) => e.title);
const invalidated = (key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  qc.setQueryData(qk.agenda(DAY), agenda(DAY, [standup, review]));
  qc.setQueryData(qk.agenda(NEXT), agenda(NEXT, []));
  qc.setQueryData(qk.dashboard(), {});
  qc.setQueryData(qk.person("p1"), {});
});

describe("useUpdateEvent", () => {
  it("a new start time re-sorts the day's events before the server answers", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateEvent());

    act(() =>
      hook.current.mutate({ event: standup, body: { start_time: "16:00:00" } }),
    );

    await waitFor(() =>
      expect(titles(DAY)).toEqual(["Design review", "Club standup"]),
    );
  });

  it("moving an event to another day moves it between the two lists at once", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateEvent());

    act(() => hook.current.mutate({ event: review, body: { date: NEXT } }));

    await waitFor(() => expect(titles(NEXT)).toEqual(["Design review"]));
    expect(titles(DAY)).toEqual(["Club standup"]);
  });

  it("a failed move puts the event back on its own day only", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdateEvent());
    act(() => hook.current.mutate({ event: review, body: { date: NEXT } }));
    await waitFor(() => expect(titles(NEXT)).toEqual(["Design review"]));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(events(DAY)).toEqual([standup, review]);
    expect(events(NEXT)).toEqual([]);
  });

  it("saves the people after the fields, shows them at once and refreshes event views", async () => {
    const patch = hold("PATCH");
    const put = hold("PUT");
    const hook = setup(() => useUpdateEvent());
    act(() =>
      hook.current.mutate({
        event: standup,
        body: { location: "Room 4" },
        personIds: ["p1"],
      }),
    );
    await waitFor(() =>
      expect(events(DAY)?.[0]).toMatchObject({
        location: "Room 4",
        person_ids: ["p1"],
      }),
    );
    expect(api.PUT).not.toHaveBeenCalled();

    await patch.ok({ ...standup, location: "Room 4" });
    await waitFor(() =>
      expect(vi.mocked(api.PUT).mock.calls[0]?.[1]).toEqual({
        params: { path: { event_id: "e1" } },
        body: { person_ids: ["p1"] },
      }),
    );
    expect(invalidated(qk.agenda(DAY))).toBe(false);

    await put.ok({ ...standup, location: "Room 4", person_ids: ["p1"] });

    await waitFor(() => expect(hook.current.isSuccess).toBe(true));
    for (const key of [qk.agenda(DAY), qk.dashboard(), qk.person("p1")])
      expect(invalidated(key)).toBe(true);
  });
});

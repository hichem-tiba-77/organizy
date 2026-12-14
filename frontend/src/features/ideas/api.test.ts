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

import { api, type Idea } from "@/lib/api";
import { qk } from "@/lib/query";

import { useConvertIdea, useUpdateIdea } from "./api";

// --- Fixtures (fake data only) ------------------------------------------------

const idea = (id: string, over: Partial<Idea> = {}): Idea => ({
  id,
  text: `Idea ${id}`,
  space_id: null,
  status: "open",
  converted_task_id: null,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  ...over,
});

const a = idea("a", {
  text: "Quiz night",
  space_id: "s1",
  created_at: "2026-12-03T10:00:00Z",
});
const b = idea("b", {
  text: "Sticker pack",
  created_at: "2026-12-02T10:00:00Z",
});

const OPEN = qk.ideas({});
const ARCHIVED = qk.ideas({ status: "archived" });
const SPACE = qk.ideas({ space_id: "s1" });
const INBOX = qk.ideas({ inbox: true });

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

const ids = (key: readonly unknown[]) =>
  qc.getQueryData<Idea[]>(key)?.map((i) => i.id);
const text = (key: readonly unknown[], id: string) =>
  qc.getQueryData<Idea[]>(key)?.find((i) => i.id === id)?.text;
const invalidated = (key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  qc.setQueryData(OPEN, [a, b]);
  qc.setQueryData(ARCHIVED, []);
  qc.setQueryData(SPACE, [a]);
  qc.setQueryData(INBOX, [b]);
  qc.setQueryData(qk.space("s1"), {});
  qc.setQueryData(qk.tasks({}), []);
});

describe("useUpdateIdea", () => {
  it("archiving moves the idea from the open lists to the archive at once", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateIdea());

    act(() => hook.current.mutate({ idea: a, patch: { status: "archived" } }));

    await waitFor(() => expect(ids(OPEN)).toEqual(["b"]));
    expect(ids(SPACE)).toEqual([]);
    expect(ids(ARCHIVED)).toEqual(["a"]);
    expect(ids(INBOX)).toEqual(["b"]);
  });

  it("moving an idea to the inbox takes it off its space's list at once", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateIdea());

    act(() => hook.current.mutate({ idea: a, patch: { space_id: null } }));

    await waitFor(() => expect(ids(SPACE)).toEqual([]));
    expect(ids(INBOX)).toEqual(["a", "b"]); // newest first
    expect(ids(OPEN)).toEqual(["a", "b"]);
  });

  it("a failed edit puts the idea back in every list and refreshes them", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdateIdea());
    act(() => hook.current.mutate({ idea: a, patch: { status: "archived" } }));
    await waitFor(() => expect(ids(ARCHIVED)).toEqual(["a"]));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(qc.getQueryData(OPEN)).toEqual([a, b]);
    expect(qc.getQueryData(SPACE)).toEqual([a]);
    expect(ids(ARCHIVED)).toEqual([]);
    for (const key of [OPEN, ARCHIVED, SPACE, qk.space("s1")])
      expect(invalidated(key)).toBe(true);
  });

  it("a failed edit keeps another idea's edit waiting its turn", async () => {
    const first = hold("PATCH");
    hold("PATCH"); // the second edit stays in flight
    const hook = setup(() => ({ one: useUpdateIdea(), two: useUpdateIdea() }));
    act(() => hook.current.one.mutate({ idea: a, patch: { text: "Quiz" } }));
    act(() =>
      hook.current.two.mutate({ idea: b, patch: { text: "Stickers" } }),
    );
    await waitFor(() => expect(text(OPEN, "b")).toBe("Stickers"));

    await first.fail();

    await waitFor(() => expect(hook.current.one.isError).toBe(true));
    expect(text(OPEN, "a")).toBe("Quiz night");
    expect(text(OPEN, "b")).toBe("Stickers");
    expect(text(INBOX, "b")).toBe("Stickers");
  });
});

describe("useConvertIdea", () => {
  it("the idea leaves the inbox at once and the task views refresh when saved", async () => {
    const req = hold("POST");
    const hook = setup(() => useConvertIdea());
    act(() => hook.current.mutate({ idea: b, body: { space_id: "s1" } }));

    await waitFor(() => expect(ids(OPEN)).toEqual(["a"]));
    expect(ids(INBOX)).toEqual([]);
    expect(invalidated(qk.tasks({}))).toBe(false);

    await req.ok({ id: "t9" });

    await waitFor(() => expect(hook.current.isSuccess).toBe(true));
    expect(invalidated(qk.tasks({}))).toBe(true);
    expect(invalidated(OPEN)).toBe(true);
  });

  it("a failed convert brings the idea back", async () => {
    const req = hold("POST");
    const hook = setup(() => useConvertIdea());
    act(() => hook.current.mutate({ idea: b, body: { space_id: "s1" } }));
    await waitFor(() => expect(ids(INBOX)).toEqual([]));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(ids(OPEN)).toEqual(["a", "b"]);
    expect(ids(INBOX)).toEqual(["b"]);
  });
});

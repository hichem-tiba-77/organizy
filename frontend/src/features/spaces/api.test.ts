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

import { api, type Department, type Space } from "@/lib/api";
import { qk } from "@/lib/query";

import {
  useArchiveSpace,
  useRenameDepartment,
  useReorderDepartments,
  useReorderSpaces,
  useUpdateSpace,
} from "./api";

// --- Fixtures (fake data only) ------------------------------------------------

const dept = (id: string, name: string, position: number): Department => ({
  id,
  space_id: "s1",
  name,
  position,
});

const space = (over: Partial<Space>): Space => ({
  id: "s1",
  name: "Robotics Club",
  color: "blue",
  icon: "🤖",
  position: 0,
  archived_at: null,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
  departments: [dept("d1", "Events", 0), dept("d2", "Design", 1)],
  ...over,
});

const s1 = space({});
const s2 = space({ id: "s2", name: "Thesis", position: 1, departments: [] });
const s3 = space({ id: "s3", name: "Side job", position: 2, departments: [] });

const ACTIVE = qk.spaces(false);
const ALL = qk.spaces(true);

// --- Network control ------------------------------------------------------------

type Reply = { data?: unknown; error?: unknown; response: Response };
type Method = "PATCH" | "POST" | "PUT";

/** A request that stays in flight until the test answers it. */
function hold(method: Method) {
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

const page = (id = "s1") => qc.getQueryData<Space>(qk.space(id));
const list = (key: readonly unknown[]) => qc.getQueryData<Space[]>(key);
const named = (key: readonly unknown[], id: string) =>
  list(key)?.find((s) => s.id === id)?.name;
const invalidated = (key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  qc.setQueryData(qk.space("s1"), s1);
  qc.setQueryData(qk.space("s2"), s2);
  qc.setQueryData(ACTIVE, [s1, s2, s3]);
  qc.setQueryData(ALL, [s1, s2, s3]);
  qc.setQueryData(qk.dashboard(), {});
  qc.setQueryData(qk.tasks({ space_id: "s1" }), []);
});

// --- Space edits --------------------------------------------------------------------

describe("useUpdateSpace", () => {
  it("renames the space in its header and the sidebar before the server answers", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateSpace("s1"));

    act(() => hook.current.mutate({ name: "Robotics Society" }));

    await waitFor(() => expect(page()?.name).toBe("Robotics Society"));
    expect(named(ACTIVE, "s1")).toBe("Robotics Society");
    expect(named(ALL, "s1")).toBe("Robotics Society");
    expect(page("s2")).toEqual(s2);
  });

  it("a failed rename puts every copy back and refreshes the space views", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdateSpace("s1"));
    act(() => hook.current.mutate({ name: "Robotics Society" }));
    await waitFor(() => expect(page()?.name).toBe("Robotics Society"));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(page()).toEqual(s1);
    expect(list(ACTIVE)).toEqual([s1, s2, s3]);
    for (const key of [ACTIVE, qk.space("s1"), qk.dashboard()])
      expect(invalidated(key)).toBe(true);
    expect(invalidated(qk.tasks({ space_id: "s1" }))).toBe(true);
  });

  // Was a bug (review 2026-12-14): the rollback restored a snapshot of every
  // cached space, undoing a rename of another space still in flight.
  it("a failed rename keeps a rename of another space still in flight", async () => {
    const first = hold("PATCH");
    hold("PATCH"); // renaming s2 stays in flight
    const hook = setup(() => ({
      one: useUpdateSpace("s1"),
      two: useUpdateSpace("s2"),
    }));
    act(() => hook.current.one.mutate({ name: "Robotics Society" }));
    act(() => hook.current.two.mutate({ name: "Master thesis" }));
    await waitFor(() => expect(named(ACTIVE, "s2")).toBe("Master thesis"));

    await first.fail();

    await waitFor(() => expect(hook.current.one.isError).toBe(true));
    expect(named(ACTIVE, "s1")).toBe("Robotics Club");
    expect(named(ACTIVE, "s2")).toBe("Master thesis");
    expect(page("s2")?.name).toBe("Master thesis");
  });

  // The field-level rollback: a failed edit of one field of a space must not
  // undo an edit of another field of the SAME space still in flight.
  it("a failed colour change keeps a rename of the same space in flight", async () => {
    const colour = hold("PATCH");
    hold("PATCH"); // the rename stays in flight
    const hook = setup(() => ({
      colour: useUpdateSpace("s1"),
      rename: useUpdateSpace("s1"),
    }));
    act(() => hook.current.colour.mutate({ color: "teal" }));
    act(() => hook.current.rename.mutate({ name: "Robotics Society" }));
    await waitFor(() => expect(page()?.name).toBe("Robotics Society"));
    expect(page()?.color).toBe("teal");

    await colour.fail();

    await waitFor(() => expect(hook.current.colour.isError).toBe(true));
    expect(page()?.color).toBe("blue");
    expect(page()?.name).toBe("Robotics Society");
    expect(named(ACTIVE, "s1")).toBe("Robotics Society");
    expect(list(ACTIVE)?.find((s) => s.id === "s1")?.color).toBe("blue");
  });
});

describe("useArchiveSpace", () => {
  it("an archived space leaves the sidebar at once but stays in the full list", async () => {
    hold("POST");
    const hook = setup(() => useArchiveSpace("s1"));

    act(() => hook.current.mutate(true));

    await waitFor(() =>
      expect(list(ACTIVE)?.map((s) => s.id)).toEqual(["s2", "s3"]),
    );
    expect(list(ALL)?.find((s) => s.id === "s1")?.archived_at).not.toBeNull();
    expect(page()?.archived_at).not.toBeNull();
    expect(api.POST).toHaveBeenCalledWith("/api/spaces/{space_id}/archive", {
      params: { path: { space_id: "s1" } },
    });
  });

  it("a failed archive brings the space back to the sidebar", async () => {
    const req = hold("POST");
    const hook = setup(() => useArchiveSpace("s1"));
    act(() => hook.current.mutate(true));
    await waitFor(() => expect(list(ACTIVE)).toHaveLength(2));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(list(ACTIVE)).toEqual([s1, s2, s3]);
    expect(page()?.archived_at).toBeNull();
  });

  // Review nit (PR #55): the space came back with the name it had BEFORE the
  // archive, hiding a rename that succeeded meanwhile.
  it("a failed archive brings the space back with a rename made meanwhile", async () => {
    const archive = hold("POST");
    const rename = hold("PATCH");
    const hook = setup(() => ({
      archive: useArchiveSpace("s1"),
      rename: useUpdateSpace("s1"),
    }));
    act(() => hook.current.archive.mutate(true));
    await waitFor(() => expect(list(ACTIVE)).toHaveLength(2));
    act(() => hook.current.rename.mutate({ name: "Robotics Society" }));
    await waitFor(() => expect(page()?.name).toBe("Robotics Society"));
    await rename.ok(space({ name: "Robotics Society" }));

    await archive.fail();

    await waitFor(() => expect(hook.current.archive.isError).toBe(true));
    expect(list(ACTIVE)?.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(named(ACTIVE, "s1")).toBe("Robotics Society");
    expect(list(ACTIVE)?.[0].archived_at).toBeNull();
  });
});

describe("useReorderSpaces", () => {
  it("reorders the sidebar at the drop and refreshes only after the last save", async () => {
    const first = hold("PUT");
    const second = hold("PUT");
    const hook = setup(() => useReorderSpaces());

    act(() => hook.current(["s2", "s1", "s3"]));
    expect(list(ACTIVE)?.map((s) => s.id)).toEqual(["s2", "s1", "s3"]);
    act(() => hook.current(["s3", "s2", "s1"]));
    expect(list(ACTIVE)?.map((s) => s.id)).toEqual(["s3", "s2", "s1"]);

    await first.ok(null);
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(2));
    expect(invalidated(ACTIVE)).toBe(false);
    expect(list(ACTIVE)?.map((s) => s.id)).toEqual(["s3", "s2", "s1"]);

    await second.ok(null);
    await waitFor(() => expect(invalidated(ACTIVE)).toBe(true));
  });
});

// --- Departments --------------------------------------------------------------------

describe("useRenameDepartment", () => {
  it("renames at once and puts the old name back on error", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useRenameDepartment("s1"));
    act(() => hook.current.mutate({ id: "d2", name: "Graphics" }));

    await waitFor(() =>
      expect(page()?.departments.map((d) => d.name)).toEqual([
        "Events",
        "Graphics",
      ]),
    );

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(page()).toEqual(s1);
    expect(invalidated(qk.space("s1"))).toBe(true);
  });
});

describe("useReorderDepartments", () => {
  it("shows the new order with fresh positions, and restores the old one on error", async () => {
    const req = hold("PUT");
    const hook = setup(() => useReorderDepartments("s1"));
    act(() => hook.current.mutate(["d2", "d1"]));

    await waitFor(() =>
      expect(page()?.departments.map((d) => [d.id, d.position])).toEqual([
        ["d2", 0],
        ["d1", 1],
      ]),
    );

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(page()?.departments).toEqual(s1.departments);
  });
});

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
  type ContactLog,
  type Person,
  type PersonNote,
} from "@/lib/api";
import { qk } from "@/lib/query";

import {
  useDeletePhoto,
  useReplace,
  useUpdateLog,
  useUpdateNote,
  useUpdatePerson,
} from "./api";

// --- Fixtures (fake people only) ----------------------------------------------

const note = (over: Partial<PersonNote>): PersonNote => ({
  id: "n1",
  person_id: "p1",
  text: "Prefers mornings",
  pinned: false,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
  ...over,
});

const log = (over: Partial<ContactLog>): ContactLog => ({
  id: "l1",
  person_id: "p1",
  date: "2026-12-08",
  kind: "call",
  text: "Talked about the workshop",
  details: null,
  created_at: "2026-12-08T10:00:00Z",
  ...over,
});

const person = (over: Partial<Person> = {}): Person => ({
  id: "p1",
  full_name: "Sami Example",
  nickname: null,
  photo_url: "/api/people/p1/photo",
  birthday: {
    day: 3,
    month: 5,
    year: null,
    next: "2027-05-03",
    age_next: null,
  },
  main_instagram: null,
  work: null,
  notes: [
    note({ id: "n2", text: "Likes tea", created_at: "2026-12-05T09:00:00Z" }),
    note({ id: "n1" }),
  ],
  contacts: [
    {
      kind: "phone",
      label: "personal",
      value: "0000 00 00 00",
      value_e164: "+213000000000",
      is_main: true,
    },
  ],
  family: [],
  linked_from: [],
  jobs: [],
  tags: [],
  custom_fields: [],
  space_ids: [],
  contact_logs: [
    log({ id: "l1" }),
    log({ id: "l2", date: "2026-12-02", created_at: "2026-12-02T10:00:00Z" }),
  ],
  last_contacted: "2026-12-08",
  tasks: [],
  events: [],
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
  ...over,
});

const p1 = person();
const p2 = person({ id: "p2", full_name: "Lina Sample" });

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

const profile = (id = "p1") => qc.getQueryData<Person>(qk.person(id));
const invalidated = (key: readonly unknown[]) =>
  qc.getQueryState(key)?.isInvalidated ?? false;

const PEOPLE = qk.people({});
const LISTS = [PEOPLE, qk.dashboard(), qk.agenda("2026-12-10"), qk.tags()];

beforeEach(() => {
  vi.clearAllMocks();
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  qc.setQueryData(qk.person("p1"), p1);
  qc.setQueryData(qk.person("p2"), p2);
  qc.setQueryData(PEOPLE, []);
  qc.setQueryData(qk.dashboard(), {});
  qc.setQueryData(qk.agenda("2026-12-10"), {});
  qc.setQueryData(qk.tags(), []);
});

// --- Basics -----------------------------------------------------------------------

describe("useUpdatePerson", () => {
  it("shows a new name at once but leaves the birthday to the server", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdatePerson("p1"));

    act(() =>
      hook.current.mutate({
        full_name: "Sami Q. Example",
        birthday: { day: 9, month: 1, year: 2001 },
      }),
    );

    await waitFor(() => expect(profile()?.full_name).toBe("Sami Q. Example"));
    expect(profile()?.birthday).toEqual(p1.birthday);
    expect(vi.mocked(api.PATCH).mock.calls[0][1]).toMatchObject({
      body: { birthday: { day: 9, month: 1, year: 2001 } },
    });
  });

  it("stores the server's profile and refreshes every list that shows people", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdatePerson("p1"));
    act(() => hook.current.mutate({ full_name: "Sami Q. Example" }));
    await waitFor(() => expect(profile()?.full_name).toBe("Sami Q. Example"));
    for (const key of LISTS) expect(invalidated(key)).toBe(false);

    const saved = person({
      full_name: "Sami Q. Example",
      updated_at: "2026-12-10T08:00:00Z",
    });
    await req.ok(saved);

    await waitFor(() => expect(hook.current.isSuccess).toBe(true));
    expect(profile()?.updated_at).toBe("2026-12-10T08:00:00Z");
    for (const key of LISTS) expect(invalidated(key)).toBe(true);
  });

  it("a failed edit puts the profile back and refetches it", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdatePerson("p1"));
    act(() => hook.current.mutate({ nickname: "Sam" }));
    await waitFor(() => expect(profile()?.nickname).toBe("Sam"));

    await req.fail();

    await waitFor(() => expect(hook.current.error).toBeInstanceOf(ApiError));
    expect(profile()).toEqual(p1);
    expect(invalidated(qk.person("p1"))).toBe(true);
    expect(invalidated(PEOPLE)).toBe(true);
  });

  it("an earlier answer doesn't undo a later edit still waiting its turn", async () => {
    const first = hold("PATCH");
    const second = hold("PATCH");
    const hook = setup(() => ({
      a: useUpdatePerson("p1"),
      b: useUpdatePerson("p1"),
    }));
    act(() => hook.current.a.mutate({ full_name: "Sami Q. Example" }));
    act(() => hook.current.b.mutate({ nickname: "Sam" }));
    await waitFor(() => expect(profile()?.nickname).toBe("Sam"));

    // The server's answer to the first edit doesn't know the nickname yet.
    await first.ok(person({ full_name: "Sami Q. Example" }));
    await waitFor(() => expect(hook.current.a.isSuccess).toBe(true));

    expect(profile()).toMatchObject({
      full_name: "Sami Q. Example",
      nickname: "Sam",
    });
    expect(invalidated(PEOPLE)).toBe(false); // refresh waits for the last write

    await waitFor(() => expect(api.PATCH).toHaveBeenCalledTimes(2));
    await second.ok(person({ full_name: "Sami Q. Example", nickname: "Sam" }));
    await waitFor(() => expect(invalidated(PEOPLE)).toBe(true));
  });

  // Was a bug (review 2026-12-14): the rollback restored the whole profile,
  // undoing another edit made meanwhile.
  it("a failed edit keeps a later edit still waiting its turn", async () => {
    const first = hold("PATCH");
    hold("PATCH"); // the later edit stays in flight
    const hook = setup(() => ({
      a: useUpdatePerson("p1"),
      b: useUpdatePerson("p1"),
    }));
    act(() => hook.current.a.mutate({ full_name: "Sami Q. Example" }));
    act(() => hook.current.b.mutate({ nickname: "Sam" }));
    await waitFor(() => expect(profile()?.nickname).toBe("Sam"));

    await first.fail();

    await waitFor(() => expect(hook.current.a.isError).toBe(true));
    expect(profile()?.full_name).toBe("Sami Example"); // the failed field is undone
    expect(profile()?.nickname).toBe("Sam"); // the other one is kept
  });
});

// --- Whole-list replaces ------------------------------------------------------------

describe("useReplace", () => {
  it("shows new contacts at once, keeping the known normalized phone", async () => {
    hold("PUT");
    const hook = setup(() => useReplace("p1", "contacts"));

    act(() =>
      hook.current.mutate([
        { kind: "phone", label: "work", value: "0000 00 00 00", is_main: true },
        {
          kind: "email",
          label: null,
          value: "sami@example.com",
          is_main: true,
        },
      ]),
    );

    await waitFor(() => expect(profile()?.contacts).toHaveLength(2));
    expect(profile()?.contacts.map((c) => [c.label, c.value_e164])).toEqual([
      ["work", "+213000000000"],
      [null, null],
    ]);
    expect(vi.mocked(api.PUT).mock.calls[0][0]).toBe(
      "/api/people/{person_id}/contacts",
    );
  });

  it("a failed tag change puts the old tags back", async () => {
    const req = hold("PUT");
    const hook = setup(() => useReplace("p1", "tags"));
    act(() => hook.current.mutate([{ kind: "hobby", value: "Chess" }]));
    await waitFor(() => expect(profile()?.tags).toHaveLength(1));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(profile()?.tags).toEqual([]);
  });

  it("a family change refreshes the other profiles (back-links), not this one", async () => {
    const req = hold("PUT");
    const hook = setup(() => useReplace("p1", "family"));
    const family = [
      { name: "Lina Sample", relation: "friend" as const, person_id: "p2" },
    ];
    act(() => hook.current.mutate(family));
    await waitFor(() => expect(profile()?.family).toEqual(family));

    await req.ok(person({ family }));

    await waitFor(() => expect(hook.current.isSuccess).toBe(true));
    expect(invalidated(qk.person("p2"))).toBe(true);
    expect(invalidated(qk.person("p1"))).toBe(false);
    expect(profile()?.family).toEqual(family);
  });
});

// --- Contact log and notes ---------------------------------------------------------

describe("useUpdateLog", () => {
  it("moving an entry's date re-sorts the log newest first at once", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateLog("p1"));

    act(() =>
      hook.current.mutate({
        log: p1.contact_logs[1],
        patch: { date: "2026-12-09" },
      }),
    );

    await waitFor(() =>
      expect(profile()?.contact_logs.map((l) => l.id)).toEqual(["l2", "l1"]),
    );
  });

  it("a failed edit puts the entry back in its place", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdateLog("p1"));
    act(() =>
      hook.current.mutate({
        log: p1.contact_logs[1],
        patch: { date: "2026-12-09", text: "Workshop follow-up" },
      }),
    );
    await waitFor(() => expect(profile()?.contact_logs[0].id).toBe("l2"));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(profile()?.contact_logs).toEqual(p1.contact_logs);
  });
});

describe("useUpdateNote", () => {
  it("pinning a note moves it to the top before the server answers", async () => {
    hold("PATCH");
    const hook = setup(() => useUpdateNote("p1"));

    act(() =>
      hook.current.mutate({ note: p1.notes[1], patch: { pinned: true } }),
    );

    await waitFor(() =>
      expect(profile()?.notes.map((n) => [n.id, n.pinned])).toEqual([
        ["n1", true],
        ["n2", false],
      ]),
    );
  });

  it("a failed pin puts the notes back in their old order", async () => {
    const req = hold("PATCH");
    const hook = setup(() => useUpdateNote("p1"));
    act(() =>
      hook.current.mutate({ note: p1.notes[1], patch: { pinned: true } }),
    );
    await waitFor(() => expect(profile()?.notes[0].id).toBe("n1"));

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(profile()?.notes).toEqual(p1.notes);
  });
});

describe("useDeletePhoto", () => {
  it("removes the photo at once and brings it back if the server refuses", async () => {
    const req = hold("DELETE");
    const hook = setup(() => useDeletePhoto("p1"));
    act(() => hook.current.mutate());
    await waitFor(() => expect(profile()?.photo_url).toBeNull());

    await req.fail();

    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(profile()?.photo_url).toBe("/api/people/p1/photo");
    expect(invalidated(PEOPLE)).toBe(true);
  });
});

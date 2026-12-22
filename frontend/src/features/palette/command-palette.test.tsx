import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const nav = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The dialog/drawer shell is not under test: a plain dialog that shows its
// children while open is enough to see the palette open and close.
vi.mock("@/components/responsive-dialog", async () => {
  const { createElement } = await import("react");
  return {
    ResponsiveDialog: ({
      open,
      title,
      children,
    }: {
      open: boolean;
      title: string;
      children: React.ReactNode;
    }) =>
      open
        ? createElement(
            "div",
            { role: "dialog", "aria-label": title },
            children,
          )
        : null,
  };
});
// Ids are picked on the device (lib/new-id): a fixed one here.
vi.mock("@/lib/new-id", () => ({ newId: () => "new-1" }));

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

import { ShellProvider, useShell } from "@/components/shell/shell-context";
import { api, type PersonCard, type Space } from "@/lib/api";

import type { SearchHit, SearchOut } from "./api";
import { CommandPalette } from "./command-palette";

// --- Fake data -----------------------------------------------------------------

const TODAY = "2026-12-10"; // a Thursday

const space = (id: string, name: string, position: number): Space => ({
  id,
  name,
  color: "blue",
  icon: "🚀",
  position,
  archived_at: null,
  created_at: "2026-12-01T09:00:00Z",
  updated_at: "2026-12-01T09:00:00Z",
  departments: [],
});
const SPACES = [
  space("s-horizon", "Horizon", 0),
  space("s-studies", "Studies", 1),
];
const SAM: PersonCard = {
  id: "p-sam",
  full_name: "Sam Example",
  nickname: null,
  photo_url: null,
  birthday: null,
  main_email: "sam@example.com",
  main_phone: null,
  main_instagram: null,
  work: null,
  space_ids: [],
  tags: [],
  last_contacted: null,
};
const hit = (over: Partial<SearchHit>): SearchHit => ({
  id: "x",
  title: "x",
  subtitle: null,
  space_id: null,
  archived: false,
  ...over,
});
const NO_HITS: SearchOut = {
  tasks: [],
  people: [],
  spaces: [],
  ideas: [],
  events: [],
};
const POSTER_HITS: SearchOut = {
  ...NO_HITS,
  tasks: [
    hit({ id: "t-1", title: "Plan the poster session", space_id: "s-horizon" }),
  ],
  people: [
    hit({ id: "p-sam", title: "Sam Example", subtitle: "Poster designer" }),
  ],
};

// --- Network ---------------------------------------------------------------------

type Reply = { data?: unknown; error?: unknown; response: Response };
const ok = (data: unknown): Reply => ({ data, response: new Response(null) });
const fail = (): Reply => ({
  error: { detail: "Server exploded" },
  response: new Response(null, { status: 500 }),
});

/** What /api/search answers, per query text. */
const search = vi.fn<(q: string) => Reply>();

// openapi-fetch's overloads type the recorded calls as never: read them plainly.
const searchCalls = () =>
  (vi.mocked(api.GET).mock.calls as unknown as [string][]).filter(
    ([path]) => path === "/api/search",
  );

beforeAll(() => {
  // jsdom lacks these; cmdk and useIsDesktop need them.
  window.matchMedia = ((query: string) => ({
    matches: true, // desktop layout
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  nav.pathname = "/";
  search.mockImplementation(() => ok(NO_HITS));
  vi.mocked(api.GET).mockImplementation((async (
    path: string,
    init?: { params?: { query?: { q?: string } } },
  ) => {
    switch (path) {
      case "/api/meta":
        return ok({
          today: TODAY,
          timezone: "Africa/Algiers",
          week_start: "sunday",
          phone_prefix: "+000",
        });
      case "/api/spaces":
        return ok(SPACES);
      case "/api/people":
        return ok([SAM]);
      case "/api/search":
        return search(init?.params?.query?.q ?? "");
      default:
        throw new Error(`unexpected GET ${path}`);
    }
  }) as never);
});

afterEach(() => localStorage.clear());

// --- Harness ---------------------------------------------------------------------

function Opener() {
  const { openPalette } = useShell();
  return (
    <button type="button" onClick={() => openPalette()}>
      Open palette
    </button>
  );
}

async function openPalette() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ShellProvider>
        <Opener />
        <CommandPalette />
      </ShellProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open palette" }));
  const input = screen.getByRole("combobox");
  // Quick add needs the server's today before it can parse dates.
  await waitFor(() => expect(api.GET).toHaveBeenCalledWith("/api/meta"));
  return { user, input };
}

const group = (name: string) => screen.getByRole("group", { name });
const addOption = (name: RegExp) => screen.findByRole("option", { name });

// --- Search ----------------------------------------------------------------------

describe("CommandPalette search", () => {
  it("shows the server's hits grouped by type, with the task's space", async () => {
    search.mockImplementation((q) =>
      ok(q === "poster" ? POSTER_HITS : NO_HITS),
    );
    const { user, input } = await openPalette();

    await user.type(input, "poster");

    const tasks = await screen.findByRole("group", { name: "Tasks" });
    expect(
      within(tasks).getByRole("option", { name: /Plan the poster session/ }),
    ).toHaveTextContent("Horizon");
    expect(
      within(group("People")).getByRole("option", { name: /Sam Example/ }),
    ).toHaveTextContent("Poster designer");
    expect(screen.queryByRole("group", { name: "Ideas" })).toBeNull();
  });

  it("choosing a task hit closes the palette and opens the task panel", async () => {
    search.mockImplementation(() => ok(POSTER_HITS));
    const { user, input } = await openPalette();
    await user.type(input, "poster");

    await user.click(
      await screen.findByRole("option", { name: /Plan the poster session/ }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.push).toHaveBeenCalledWith("/?task=t-1", { scroll: false });
  });

  it("says nothing matches when every group comes back empty", async () => {
    const { user, input } = await openPalette();

    await user.type(input, "zzz");

    expect(await screen.findByText("Nothing matches “zzz”.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a failed search says so, and Try again asks the server again", async () => {
    search.mockImplementationOnce(() => fail());
    search.mockImplementation(() => ok(POSTER_HITS));
    const { user, input } = await openPalette();
    await user.type(input, "poster");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Search didn.t load/);
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    const before = searchCalls().length;

    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("option", { name: /Plan the poster session/ }),
    ).toBeVisible();
    expect(searchCalls().length).toBe(before + 1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("'Add instead' turns the query into a task to add", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({ id: "t-new", space_id: "s-horizon", title: "Buy chairs" }) as never,
    );
    const { user, input } = await openPalette();
    await user.type(input, "Buy chairs");

    const instead = await screen.findByRole("group", { name: "Add instead" });
    expect(
      within(instead).getByRole("option", { name: "New idea “Buy chairs”" }),
    ).toBeVisible();
    await user.click(
      within(instead).getByRole("option", { name: "New task “Buy chairs”" }),
    );

    expect(input).toHaveValue("t Buy chairs ");
    await user.click(await addOption(/^Task: Buy chairs/));
    expect(api.POST).toHaveBeenCalledWith("/api/tasks", {
      body: {
        id: "new-1",
        title: "Buy chairs",
        space_id: "s-horizon",
        due_date: null,
      },
    });
  });

  it("'New idea' saves at once: one Enter (user test 11)", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({ id: "i-new", text: "Buy chairs" }) as never,
    );
    const { user, input } = await openPalette();
    await user.type(input, "Buy chairs");
    await screen.findByRole("group", { name: "Add instead" });

    // A click runs the same onSelect as Enter on the highlighted row.
    await user.click(
      screen.getByRole("option", { name: "New idea “Buy chairs”" }),
    );

    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith("/api/ideas", {
        body: { id: "new-1", text: "Buy chairs", space_id: null },
      }),
    );
  });

  it("'New idea' reads #space instead of saving it as text", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({ id: "i-new", text: "Buy chairs" }) as never,
    );
    const { user, input } = await openPalette();
    await user.type(input, "Buy chairs #horizon");
    await screen.findByRole("group", { name: "Add instead" });

    await user.click(
      screen.getByRole("option", { name: "New idea “Buy chairs #horizon”" }),
    );

    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith("/api/ideas", {
        body: { id: "new-1", text: "Buy chairs", space_id: "s-horizon" },
      }),
    );
  });

  it("'New idea' keeps an unknown #word as text, like 'i …'", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({ id: "i-new", text: "Buy chairs #nowhere" }) as never,
    );
    const { user, input } = await openPalette();
    await user.type(input, "Buy chairs #nowhere");
    await screen.findByRole("group", { name: "Add instead" });

    await user.click(
      screen.getByRole("option", { name: "New idea “Buy chairs #nowhere”" }),
    );

    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith("/api/ideas", {
        body: { id: "new-1", text: "Buy chairs #nowhere", space_id: null },
      }),
    );
  });
});

// --- Quick add -------------------------------------------------------------------

describe("CommandPalette quick add", () => {
  it("t … sends the title, #space, weekday, !priority and links @person", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({
        id: "t-new",
        space_id: "s-studies",
        title: "Call the admin",
      }) as never,
    );
    vi.mocked(api.PUT).mockResolvedValue(
      ok({
        id: "t-new",
        space_id: "s-studies",
        title: "Call the admin",
      }) as never,
    );
    const { user, input } = await openPalette();

    await user.type(input, "t Call the admin #studies fri !high @sam");
    await user.click(await addOption(/^Task: Call the admin/));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.POST).toHaveBeenCalledWith("/api/tasks", {
      body: {
        id: "new-1",
        title: "Call the admin",
        space_id: "s-studies",
        due_date: "2026-12-11",
        priority: "high",
      },
    });
    await waitFor(() =>
      expect(api.PUT).toHaveBeenCalledWith("/api/tasks/{task_id}/people", {
        params: { path: { task_id: "t-new" } },
        body: { person_ids: ["p-sam"] },
      }),
    );
  });

  it("on a space page a task without #space goes to that space", async () => {
    nav.pathname = "/spaces/s-studies";
    vi.mocked(api.POST).mockResolvedValue(
      ok({
        id: "t-new",
        space_id: "s-studies",
        title: "Read chapter 3",
      }) as never,
    );
    const { user, input } = await openPalette();

    await user.type(input, "t Read chapter 3");
    await user.click(await addOption(/^Task: Read chapter 3/));

    expect(api.POST).toHaveBeenCalledWith("/api/tasks", {
      body: {
        id: "new-1",
        title: "Read chapter 3",
        space_id: "s-studies",
        due_date: null,
      },
    });
  });

  it("e … sends the event's day, start and end times and space", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({ id: "e-new", date: "2026-12-15" }) as never,
    );
    const { user, input } = await openPalette();

    await user.type(input, "e Club meeting tue 14:00-15:30 #horizon");
    await user.click(await addOption(/^Event: Club meeting/));

    expect(api.POST).toHaveBeenCalledWith("/api/events", {
      body: {
        id: "new-1",
        title: "Club meeting",
        date: "2026-12-15",
        start_time: "14:00",
        end_time: "15:30",
        space_id: "s-horizon",
      },
    });
  });

  it("an event without a time explains why and can't be added", async () => {
    const { user, input } = await openPalette();

    await user.type(input, "e Club meeting");
    const option = await addOption(/^Event: Club meeting/);

    expect(screen.getByText("Add a time, e.g. 14:00")).toBeVisible();
    expect(option).toHaveAttribute("aria-disabled", "true");
    await user.click(option);
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("s … ^task finds the task and adds the step to the one chosen", async () => {
    search.mockImplementation((q) =>
      ok(q === "poster" ? POSTER_HITS : NO_HITS),
    );
    vi.mocked(api.POST).mockResolvedValue(ok({ id: "st-new" }) as never);
    const { user, input } = await openPalette();

    await user.type(input, "s Buy paper ^poster");
    await user.click(await addOption(/“Buy paper” → Plan the poster session/));

    expect(api.POST).toHaveBeenCalledWith("/api/tasks/{task_id}/steps", {
      params: { path: { task_id: "t-1" } },
      body: { id: "new-1", title: "Buy paper" },
    });
  });

  it("p … creates the person and opens their page", async () => {
    vi.mocked(api.POST).mockResolvedValue(
      ok({ id: "p-new", full_name: "Nadia Example" }) as never,
    );
    const { user, input } = await openPalette();

    await user.type(input, "p Nadia Example");
    await user.click(await addOption(/^Person: Nadia Example/));

    expect(api.POST).toHaveBeenCalledWith("/api/people", {
      body: { id: "new-1", full_name: "Nadia Example" },
    });
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/people/p-new"));
  });

  it("a prefix alone asks for a title", async () => {
    const { user, input } = await openPalette();

    await user.type(input, "i ");

    expect(await screen.findByText("Type a title…")).toBeVisible();
    expect(screen.queryByRole("option")).toBeNull();
  });

  it("a failed add reopens the palette with the text, so nothing is lost", async () => {
    vi.mocked(api.POST).mockResolvedValue(fail() as never);
    const { user, input } = await openPalette();

    await user.type(input, "i Workshop on Docker");
    await user.click(await addOption(/^Idea: Workshop on Docker/));

    expect(api.POST).toHaveBeenCalledWith("/api/ideas", {
      body: { id: "new-1", text: "Workshop on Docker", space_id: null },
    });
    await waitFor(() =>
      expect(screen.getByRole("combobox")).toHaveValue("i Workshop on Docker"),
    );
  });
});

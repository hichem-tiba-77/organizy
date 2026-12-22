import { clearDrafts } from "@/lib/drafts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The page Quick add is opened from (tests set it before rendering).
const nav = { pathname: "/", search: "" };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The dialog/drawer shell is not under test: a plain dialog that shows its
// children while open is enough to see the sheet open and close.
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
vi.mock("@/lib/new-id", () => ({ newId: () => "t-1" }));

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

import { toast } from "sonner";

import { api, type PersonCard, type Space } from "@/lib/api";

import { QuickAdd } from "./quick-add";
import { ShellProvider, useShell, type QuickAddKind } from "./shell-context";

// --- Fake data -----------------------------------------------------------------

const TODAY = "2026-12-10";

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

type Reply = { data?: unknown; error?: unknown; response: Response };
const ok = (data: unknown): Reply => ({ data, response: new Response(null) });
const fail = (): Reply => ({
  error: { detail: "Server exploded" },
  response: new Response(null, { status: 500 }),
});

/** The server echoes the task it was sent, with an id. */
function echoTasks() {
  let n = 0;
  vi.mocked(api.POST).mockImplementation((async (
    path: string,
    init: { body: Record<string, unknown> },
  ) =>
    path === "/api/tasks"
      ? ok({ id: `t-${++n}`, ...init.body })
      : ok({ id: "i-1", ...init.body })) as never);
  vi.mocked(api.PUT).mockResolvedValue(
    ok({ id: "t-1", space_id: "s-studies", title: "x" }) as never,
  );
}

// openapi-fetch's overloads type the recorded calls as never: read them plainly.
const taskBodies = () =>
  (vi.mocked(api.POST).mock.calls as unknown as [string, { body: unknown }][])
    .filter(([path]) => path === "/api/tasks")
    .map(([, init]) => init.body);

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  // jsdom lacks it; the Radix Switch measures itself with one.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  clearDrafts();
  vi.clearAllMocks();
  localStorage.clear();
  nav.pathname = "/";
  nav.search = "";
  vi.mocked(api.GET).mockImplementation((async (path: string) => {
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
      default:
        throw new Error(`unexpected GET ${path}`);
    }
  }) as never);
});

// --- Harness ---------------------------------------------------------------------

function Controls({
  kind,
  spaceId,
}: {
  kind?: QuickAddKind;
  spaceId?: string;
}) {
  const { openQuickAdd, closeQuickAdd, palette } = useShell();
  return (
    <>
      <button type="button" onClick={() => openQuickAdd(kind, spaceId)}>
        Open quick add
      </button>
      <button type="button" onClick={closeQuickAdd}>
        Close quick add
      </button>
      <output aria-label="Palette">
        {palette.open ? `open: ${palette.text}` : "closed"}
      </output>
    </>
  );
}

function renderQuickAdd(opts: { kind?: QuickAddKind; spaceId?: string } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ShellProvider>
        <Controls {...opts} />
        <QuickAdd />
      </ShellProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  const open = async () => {
    await user.click(screen.getByRole("button", { name: "Open quick add" }));
    // Space chips render once spaces have loaded.
    await screen.findByRole("radio", { name: /Horizon/ });
  };
  return { user, open };
}

const addTask = () => screen.getByRole("button", { name: "Add task" });
const spaceChip = (name: string) =>
  screen.getByRole("radio", { name: new RegExp(name) });

// --- Tests -----------------------------------------------------------------------

describe("QuickAdd", () => {
  it("adds a task with the chosen space, due chip and priority, then closes", async () => {
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Book the room",
    );
    await user.click(spaceChip("Studies"));
    await user.click(screen.getByRole("radio", { name: "Tomorrow" }));
    await user.click(screen.getByRole("button", { name: /More options/ }));
    await user.click(screen.getByRole("radio", { name: "High" }));
    await user.click(addTask());

    expect(taskBodies()).toEqual([
      {
        id: "t-1",
        title: "Book the room",
        space_id: "s-studies",
        due_date: "2026-12-11",
        priority: "high",
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toast.success).toHaveBeenCalledWith("Task added", expect.anything());
  });

  it("#space, !priority and @name in the title win over the chips and link the person", async () => {
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Call the admin #studies !low @sam",
    );

    expect(
      screen.getByText(
        "From your text: Studies · Low priority · with Sam Example",
      ),
    ).toBeVisible();
    await user.click(addTask());

    expect(taskBodies()).toEqual([
      {
        id: "t-1",
        title: "Call the admin",
        space_id: "s-studies",
        due_date: null,
        priority: "low",
      },
    ]);
    // The link is a second call, once the task exists.
    await waitFor(() =>
      expect(api.PUT).toHaveBeenCalledWith("/api/tasks/{task_id}/people", {
        params: { path: { task_id: "t-1" } },
        body: { person_ids: ["p-sam"] },
      }),
    );
  });

  it("the Idea tab saves an idea to the Inbox by default", async () => {
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    await user.click(screen.getByRole("radio", { name: "Idea" }));
    await user.type(
      screen.getByRole("textbox", { name: "Idea" }),
      "Workshop on Docker",
    );
    expect(screen.getByRole("radio", { name: "Inbox" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save idea" }));

    expect(api.POST).toHaveBeenCalledWith("/api/ideas", {
      body: { id: "t-1", text: "Workshop on Docker", space_id: null },
    });
  });

  it("Keep open clears the text for the next task and keeps space, date and priority", async () => {
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();
    const title = screen.getByRole("textbox", { name: "Task title" });

    await user.click(
      screen.getByRole("switch", { name: "Keep open to add another" }),
    );
    await user.click(spaceChip("Studies"));
    await user.click(screen.getByRole("radio", { name: "Today" }));
    await user.click(screen.getByRole("button", { name: /More options/ }));
    await user.click(screen.getByRole("radio", { name: "Low" }));
    await user.type(title, "Read chapter 3");
    await user.click(addTask());

    await waitFor(() => expect(title).toHaveValue(""));
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(title).toHaveFocus();
    expect(toast.success).toHaveBeenCalledWith(
      "Added “Read chapter 3”",
      expect.objectContaining({ id: "quick-add" }),
    );

    await user.type(title, "Read chapter 4");
    await user.click(addTask());

    await waitFor(() => expect(taskBodies()).toHaveLength(2));
    const same = { space_id: "s-studies", due_date: TODAY, priority: "low" };
    expect(taskBodies()).toEqual([
      { id: "t-1", title: "Read chapter 3", ...same },
      { id: "t-1", title: "Read chapter 4", ...same },
    ]);
  });

  it("Keep open is remembered for the next time the sheet opens", async () => {
    const { user, open } = renderQuickAdd();
    await open();
    await user.click(
      screen.getByRole("switch", { name: "Keep open to add another" }),
    );
    await user.click(screen.getByRole("button", { name: "Close quick add" }));
    await open();

    expect(
      screen.getByRole("switch", { name: "Keep open to add another" }),
    ).toBeChecked();
  });

  it("a new task defaults to the last space a task was added to", async () => {
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();
    expect(spaceChip("Horizon")).toBeChecked(); // nothing remembered: the first

    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Revise #studies",
    );
    await user.click(addTask());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await open();
    expect(spaceChip("Studies")).toBeChecked();
  });

  it("a remembered space that no longer exists falls back to the first one", async () => {
    localStorage.setItem("organizy.quick-add.space", "s-deleted");
    const { open } = renderQuickAdd();
    await open();

    expect(spaceChip("Horizon")).toBeChecked();
  });

  it("a failed add keeps the sheet open with the text", async () => {
    vi.mocked(api.POST).mockResolvedValue(fail() as never);
    const { user, open } = renderQuickAdd();
    await open();
    const title = screen.getByRole("textbox", { name: "Task title" });

    await user.type(title, "Book the room");
    await user.click(addTask());

    await waitFor(() => expect(addTask()).toBeEnabled());
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(title).toHaveValue("Book the room");
  });

  it("'Or add an event' swaps the sheet for the palette with the e prefix", async () => {
    const { user, open } = renderQuickAdd();
    await open();

    await user.click(screen.getByRole("button", { name: "an event" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status", { name: "Palette" })).toHaveTextContent(
      "open: e",
    );
  });
});

// User tests 2026-12-14: Quick add follows the page it is opened from.
describe("QuickAdd on a page", () => {
  const pinBodies = () =>
    (vi.mocked(api.POST).mock.calls as unknown as [string, { body: unknown }][])
      .filter(([path]) => path === "/api/pins")
      .map(([, init]) => init.body);

  it("on a space page, the new task goes to that space (not the first one)", async () => {
    nav.pathname = "/spaces/s-studies";
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    expect(spaceChip("Studies")).toBeChecked();
    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Lab report",
    );
    await user.click(addTask());

    expect(taskBodies()).toEqual([
      expect.objectContaining({ title: "Lab report", space_id: "s-studies" }),
    ]);
  });

  it("an explicit space still wins over the page", async () => {
    nav.pathname = "/spaces/s-studies";
    const { open } = renderQuickAdd({ spaceId: "s-horizon" });
    await open();

    expect(spaceChip("Horizon")).toBeChecked();
  });

  it("on Today, the new task is pinned to the day being viewed", async () => {
    nav.pathname = "/today";
    nav.search = "date=2026-12-12";
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    expect(
      screen.getByRole("switch", { name: /Pin to Sat 12 Dec/ }),
    ).toBeChecked();
    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Print the slides",
    );
    await user.click(addTask());

    await waitFor(() =>
      expect(pinBodies()).toEqual([
        { id: "t-1", date: "2026-12-12", task_id: "t-1" },
      ]),
    );
  });

  it("on Today with no date, it pins to today; the switch can turn it off", async () => {
    nav.pathname = "/today";
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    const pin = screen.getByRole("switch", { name: /Pin to today/i });
    expect(pin).toBeChecked();
    await user.click(pin);
    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Someday",
    );
    await user.click(addTask());

    await waitFor(() => expect(taskBodies()).toHaveLength(1));
    expect(pinBodies()).toEqual([]);
  });

  it("a failed pin keeps the task and says so in one error message", async () => {
    nav.pathname = "/today";
    vi.mocked(api.POST).mockImplementation((async (
      path: string,
      init: { body: Record<string, unknown> },
    ) =>
      path === "/api/tasks"
        ? ok({ id: "t-1", ...init.body })
        : fail()) as never);
    const { user, open } = renderQuickAdd();
    await open();

    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Print the slides",
    );
    await user.click(addTask());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Task added, but it couldn’t be pinned",
        expect.anything(),
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("elsewhere there is no pin switch", async () => {
    const { open } = renderQuickAdd();
    await open();

    expect(screen.queryByRole("switch", { name: /Pin to/ })).toBeNull();
  });

  it("closes when the page changes, and opens normally on the new page", async () => {
    const queryClient = new QueryClient();
    const tree = () => (
      <QueryClientProvider client={queryClient}>
        <ShellProvider>
          <Controls />
          <QuickAdd />
        </ShellProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(tree());
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open quick add" }));
    expect(screen.getByRole("dialog")).toBeVisible();

    nav.pathname = "/people";
    rerender(tree());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Open quick add" }));
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("on a person's page, the new task is linked to that person", async () => {
    nav.pathname = "/people/p-sam";
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    expect(screen.getByText(/with Sam Example/)).toBeVisible();
    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Send the brief",
    );
    await user.click(addTask());

    expect(taskBodies()).toEqual([
      expect.objectContaining({ title: "Send the brief" }),
    ]);
    await waitFor(() =>
      expect(api.PUT).toHaveBeenCalledWith("/api/tasks/{task_id}/people", {
        params: { path: { task_id: "t-1" } },
        body: { person_ids: ["p-sam"] },
      }),
    );
  });

  it("the person from the page can be removed before adding", async () => {
    nav.pathname = "/people/p-sam";
    echoTasks();
    const { user, open } = renderQuickAdd();
    await open();

    await user.click(await screen.findByRole("button", { name: "Remove" }));
    expect(screen.queryByText(/Linked with Sam Example/)).toBeNull();
    await user.type(
      screen.getByRole("textbox", { name: "Task title" }),
      "Solo task",
    );
    await user.click(addTask());

    await waitFor(() => expect(taskBodies()).toHaveLength(1));
    expect(api.PUT).not.toHaveBeenCalled();
  });
});

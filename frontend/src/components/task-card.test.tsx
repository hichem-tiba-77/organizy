import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PersonCard, Task } from "@/lib/api";

import { TaskCard } from "./task-card";

const person = (id: string, full_name: string): PersonCard => ({
  id,
  full_name,
  nickname: null,
  photo_url: null,
  birthday: null,
  main_email: null,
  main_phone: null,
  main_instagram: null,
  work: null,
  space_ids: [],
  tags: [],
  last_contacted: null,
});

// The card only reads the people map; no fetching in these tests.
vi.mock("@/features/people/api", () => ({
  usePeopleMap: () =>
    new Map([
      ["p-1", person("p-1", "Sam Example")],
      ["p-2", person("p-2", "Alex Sample")],
    ]),
}));

const TODAY = "2026-12-10";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "t-1",
    space_id: "s-1",
    department_id: null,
    title: "Book the room",
    description: null,
    due_date: null,
    priority: "medium",
    status: "todo",
    progress: 0,
    completed_at: null,
    waiting_on_person_id: null,
    waiting_on_text: null,
    nudge_on: null,
    is_recurring: false,
    recurrence: null,
    source_idea_id: null,
    person_ids: [],
    position: 0,
    steps_total: 0,
    steps_done: 0,
    created_at: "2026-12-01T09:00:00Z",
    updated_at: "2026-12-01T09:00:00Z",
    ...overrides,
  };
}

describe("TaskCard", () => {
  it("shows the title and opens the task when clicked", async () => {
    const onOpen = vi.fn();
    render(<TaskCard task={makeTask()} onOpen={onOpen} />);
    await userEvent.setup().click(screen.getByRole("button"));
    expect(screen.getByText("Book the room")).toBeInTheDocument();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("hides the progress bar for an open task with no steps", () => {
    render(<TaskCard task={makeTask()} onOpen={() => {}} />);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the progress bar and step count when the task has steps", () => {
    const task = makeTask({ steps_total: 5, steps_done: 2, progress: 40 });
    render(<TaskCard task={task} onOpen={() => {}} />);
    expect(
      screen.getByRole("progressbar", { name: "Book the room progress" }),
    ).toHaveAttribute("aria-valuenow", "40");
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByText("2/5")).toBeInTheDocument();
  });

  it("a done task is struck through, faded, full and never overdue", () => {
    const task = makeTask({
      status: "done",
      progress: 100,
      due_date: "2026-12-08",
    });
    const { container } = render(
      <TaskCard task={task} today={TODAY} onOpen={() => {}} />,
    );
    expect(screen.getByText("Book the room")).toHaveClass("line-through");
    expect(container.firstChild).toHaveClass("opacity-70");
    expect(
      screen.getByRole("progressbar", { name: "Book the room progress" }),
    ).toHaveAttribute("aria-valuenow", "100");
    // A done task shows the plain date, not "2 d ago" in red.
    expect(screen.getByText("8 Dec")).toBeInTheDocument();
    expect(screen.queryByText("(overdue)")).not.toBeInTheDocument();
  });

  it("hides the default pills (medium priority, to-do status)", () => {
    render(<TaskCard task={makeTask()} onOpen={() => {}} />);
    expect(screen.queryByText(/priority$/)).not.toBeInTheDocument();
    expect(screen.queryByText("To do")).not.toBeInTheDocument();
  });

  it("shows a non-default priority and status", () => {
    const task = makeTask({ priority: "high", status: "waiting" });
    render(<TaskCard task={task} onOpen={() => {}} />);
    expect(screen.getByText("High priority")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
  });

  it("shows linked people as avatars, with a fallback name", () => {
    const task = makeTask({ person_ids: ["p-1", "p-2", "p-unknown"] });
    render(<TaskCard task={task} onOpen={() => {}} />);
    expect(screen.getByRole("img", { name: "Sam Example" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Alex Sample" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Person" })).toBeVisible();
  });

  // User tests 2026-12-14: the space page hid a late nudge (Home showed it).
  it("a waiting task whose nudge date has passed shows as late", () => {
    render(
      <TaskCard
        task={makeTask({ status: "waiting", nudge_on: "2026-12-06" })}
        today={TODAY}
        onOpen={() => {}}
      />,
    );
    expect(screen.getByText("Late · nudge was due 4 d ago")).toBeVisible();
  });

  it("a waiting task with a nudge to come shows the date, not late", () => {
    render(
      <TaskCard
        task={makeTask({ status: "waiting", nudge_on: "2026-12-11" })}
        today={TODAY}
        onOpen={() => {}}
      />,
    );
    expect(screen.getByText("Nudge tomorrow")).toBeVisible();
    expect(screen.queryByText(/Late/)).toBeNull();
  });
});

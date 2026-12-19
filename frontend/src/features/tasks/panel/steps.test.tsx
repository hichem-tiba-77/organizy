import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Step } from "@/lib/api";

import { StepsSection } from "./steps";

const m = vi.hoisted(() => ({
  setDone: vi.fn(),
  update: vi.fn(),
  add: vi.fn(),
  remove: vi.fn(),
  reorder: vi.fn(),
  toggle: vi.fn(),
  pinned: false,
}));

// The mutation hooks are tested on their own; here we only check which
// action each control fires. isTempId stays real.
vi.mock("@/features/tasks/api", async (orig) => ({
  ...(await orig<typeof import("@/features/tasks/api")>()),
  useSetStepDone: () => ({ mutate: m.setDone }),
  useUpdateStep: () => ({ mutate: m.update }),
  useAddStep: () => ({ mutate: m.add, mutateAsync: m.add }),
  useDeleteStep: () => ({ mutate: m.remove }),
  useReorderSteps: () => ({ mutate: m.reorder }),
}));
vi.mock("@/features/tasks/card-actions", () => ({
  // toggle reports the row's target: a wrong step id fails the test.
  useTodayPin: (target: unknown) => ({
    pinned: m.pinned,
    toggle: () => m.toggle(target),
    ready: true,
    pending: false,
  }),
}));
vi.mock("@/features/meta/api", () => ({
  useMeta: () => ({ data: undefined }),
}));

const TASK = "t-1";
const TODAY = "2026-12-10";

function makeStep(overrides: Partial<Step> = {}): Step {
  return {
    id: "st-1",
    task_id: TASK,
    title: "Draft the poster",
    weight: 1,
    done: false,
    done_at: null,
    due_date: null,
    position: 0,
    ...overrides,
  };
}

function renderSteps(steps: Step[], onChecked = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <StepsSection
        taskId={TASK}
        steps={steps}
        today={TODAY}
        onChecked={onChecked}
      />
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onChecked };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.pinned = false;
});

describe("StepsSection step row", () => {
  it("checking a step sets it done and hands the answer to the panel", async () => {
    const { user, onChecked } = renderSteps([makeStep()]);
    await user.click(
      screen.getByRole("checkbox", { name: "Check Draft the poster" }),
    );
    expect(m.setDone).toHaveBeenCalledWith(
      { stepId: "st-1", done: true, taskId: TASK },
      { onSuccess: onChecked },
    );
  });

  it.each([
    [1, "Small", 2],
    [2, "Medium", 3],
    [3, "Large", 1],
  ])("the weight chip cycles %i (%s) to %i", async (weight, long, next) => {
    const { user } = renderSteps([makeStep({ weight })]);
    await user.click(
      screen.getByRole("button", { name: `Weight: ${long}. Change` }),
    );
    expect(m.update).toHaveBeenCalledWith({
      stepId: "st-1",
      body: { weight: next },
    });
  });

  it("renames a step in place (Enter saves)", async () => {
    const { user } = renderSteps([makeStep()]);
    await user.click(
      screen.getByRole("button", { name: "Step: Draft the poster. Edit" }),
    );
    const input = screen.getByRole("textbox", { name: "Step" });
    await user.clear(input);
    await user.type(input, "Print the poster{Enter}");
    expect(m.update).toHaveBeenCalledWith({
      stepId: "st-1",
      body: { title: "Print the poster" },
    });
  });

  it("the ⋮ menu offers due date, pin to today and delete", async () => {
    const { user } = renderSteps([makeStep()]);
    await user.click(
      screen.getByRole("button", { name: "More for Draft the poster" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Due date…" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("On Today")).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Pin to today" }));
    expect(m.toggle).toHaveBeenCalledWith({ step_id: "st-1" });
  });

  it("a step on Today says so, and the menu removes it (user test 7)", async () => {
    m.pinned = true;
    const { user } = renderSteps([makeStep({ done: true })]);

    expect(screen.getByText("On Today")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "More for Draft the poster" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Remove from Today" }),
    );
    expect(m.toggle).toHaveBeenCalledWith({ step_id: "st-1" });
  });

  it("deleting from the menu removes the step", async () => {
    const { user } = renderSteps([makeStep()]);
    await user.click(
      screen.getByRole("button", { name: "More for Draft the poster" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Delete step" }));
    expect(m.remove).toHaveBeenCalledWith("st-1");
  });

  it("a done step cannot be pinned to today", async () => {
    const { user } = renderSteps([makeStep({ done: true })]);
    await user.click(
      screen.getByRole("button", { name: "More for Draft the poster" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Delete step" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Pin to today" }),
    ).not.toBeInTheDocument();
  });

  it("a step not saved yet (temp id) has every control disabled", () => {
    renderSteps([makeStep({ id: "tmp-1" })]);
    expect(
      screen.getByRole("checkbox", { name: "Check Draft the poster" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Reorder Draft the poster" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Weight: Small. Change" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "More for Draft the poster" }),
    ).toBeDisabled();
    // No id to rename it with: plain text, not an edit button.
    expect(screen.getByText("Draft the poster")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Step: .*Edit$/ }),
    ).not.toBeInTheDocument();
  });
});

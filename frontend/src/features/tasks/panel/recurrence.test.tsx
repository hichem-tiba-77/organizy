import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { RecurrenceEditor } from "./recurrence";

vi.mock("@/features/meta/api", () => ({
  useMeta: () => ({ data: { week_start: "sunday" } }),
}));

function renderEditor() {
  const onSave = vi.fn();
  render(
    <RecurrenceEditor
      rule={null}
      today="2026-12-10"
      onSave={onSave}
      onCancel={() => {}}
    />,
  );
  return { user: userEvent.setup(), onSave };
}

function day(name: string) {
  const group = screen.getByRole("group", { name: "Days of the week" });
  return within(group).getByRole("button", { name: new RegExp(name) });
}

describe("RecurrenceEditor weekly days", () => {
  it("starts on the work week, Sun–Thu (user test 9)", async () => {
    const { user } = renderEditor();
    await user.click(screen.getByRole("radio", { name: "Weekly" }));

    for (const on of ["Sun", "Mon", "Tue", "Wed", "Thu"]) {
      expect(day(on)).toHaveAttribute("aria-pressed", "true");
    }
    for (const off of ["Fri", "Sat"]) {
      expect(day(off)).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.getByText("Weekdays")).toBeInTheDocument();
  });

  it("tells screen readers when a day is turned on (user test 10)", async () => {
    const { user, onSave } = renderEditor();
    await user.click(screen.getByRole("radio", { name: "Weekly" }));

    await user.click(day("Fri"));

    expect(day("Fri")).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /save|repeat/i }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ weekdays: [1, 2, 3, 4, 5, 7] }),
    );
  });
});

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DateField } from "./date-field";

const meta = vi.hoisted(() => ({ week_start: "sunday" }));
// The server's settings; "today" itself is passed in as a prop.
vi.mock("@/features/meta/api", () => ({
  useMeta: () => ({ data: { week_start: meta.week_start } }),
}));

const TODAY = "2026-12-10"; // a Thursday

beforeEach(() => {
  meta.week_start = "sunday";
});

function renderField(
  props: Partial<React.ComponentProps<typeof DateField>> = {},
) {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(
    <DateField
      value={null}
      onChange={onChange}
      today={TODAY}
      label="Due date"
      {...props}
    >
      <button type="button">Set due date</button>
    </DateField>,
  );
  const open = async () => {
    await user.click(screen.getByRole("button", { name: "Set due date" }));
    return screen.getByRole("dialog", { name: "Due date" });
  };
  return { onChange, user, open };
}

describe("DateField", () => {
  it("a quick chip picks a day relative to the server's today, then closes", async () => {
    const { onChange, user, open } = renderField();
    const popover = await open();
    await user.click(within(popover).getByRole("radio", { name: "Tomorrow" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-12-11");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("No date clears the date", async () => {
    const { onChange, user, open } = renderField({ value: TODAY });
    await user.click(
      within(await open()).getByRole("radio", { name: "No date" }),
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("not clearable: no No date chip", async () => {
    const { open } = renderField({ value: TODAY, clearable: false });
    expect(
      within(await open()).queryByRole("radio", { name: "No date" }),
    ).not.toBeInTheDocument();
  });

  it("a calendar day is sent as a plain YYYY-MM-DD date", async () => {
    const { onChange, user, open } = renderField({ value: "2026-12-03" });
    const popover = await open();
    await user.click(
      within(popover).getByRole("button", { name: /December 24/ }),
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2026-12-24");
  });

  it("past: offers Yesterday and no future days", async () => {
    const { onChange, user, open } = renderField({ past: true });
    const popover = await open();
    expect(
      within(popover).getByRole("radio", { name: "Yesterday" }),
    ).toBeVisible();
    expect(
      within(popover).queryByRole("radio", { name: "Tomorrow" }),
    ).not.toBeInTheDocument();
    const tomorrow = within(popover).getByRole("button", {
      name: /December 11/,
    });
    expect(tomorrow).toBeDisabled();
    await user.click(tomorrow);
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ["sunday", /^Sunday, November 29th/],
    ["monday", /^Monday, November 30th/],
  ])(
    "the week starts on the server's week_start (%s)",
    async (start, first) => {
      meta.week_start = start;
      const { open } = renderField();
      // December 2026 begins on a Tuesday: the first cell shows where weeks start.
      const days = within(await open()).getAllByRole("button", {
        name: /day, \w+ \d+\w\w, 2026$/,
      });
      expect(days[0]).toHaveAccessibleName(first);
    },
  );
});

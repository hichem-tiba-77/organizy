import { render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ResponsiveDialog } from "./responsive-dialog";

const screenSize = vi.hoisted(() => ({ desktop: false }));
vi.mock("@/hooks/use-media-query", () => ({
  useIsDesktop: () => screenSize.desktop,
  useMediaQuery: () => false,
}));

/** Stands in for Chrome's CloseWatcher (the Android back gesture). */
class FakeWatcher {
  static all: FakeWatcher[] = [];
  onclose: (() => void) | null = null;
  destroyed = false;
  constructor() {
    FakeWatcher.all.push(this);
  }
  destroy() {
    this.destroyed = true;
  }
  back() {
    if (!this.destroyed) this.onclose?.();
  }
}

beforeEach(() => {
  screenSize.desktop = false;
  (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
});
afterEach(() => {
  FakeWatcher.all = [];
  delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
});

function renderDialog(
  props: Partial<React.ComponentProps<typeof ResponsiveDialog>> = {},
) {
  const onOpenChange = vi.fn();
  render(
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title="New space"
      {...props}
    >
      <label>
        Name <input />
      </label>
    </ResponsiveDialog>,
  );
  return { onOpenChange };
}

describe.each([
  ["phone", false],
  ["desktop", true],
])("ResponsiveDialog on %s", (_where, desktop) => {
  beforeEach(() => {
    screenSize.desktop = desktop;
  });

  it("is a dialog named by its title, with its content", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: "New space" });
    expect(dialog).toContainElement(
      screen.getByRole("textbox", { name: "Name" }),
    );
  });

  it("is described by its description when given", () => {
    renderDialog({ description: "Spaces hold your tasks." });
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "Spaces hold your tasks.",
    );
  });

  it("falls back to the title as description (no Radix warning)", () => {
    renderDialog();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("New space");
  });

  it("renders nothing while closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("ResponsiveDialog and the back gesture", () => {
  it("phone: Back closes the sheet", () => {
    const { onOpenChange } = renderDialog();
    expect(FakeWatcher.all).toHaveLength(1);
    FakeWatcher.all[0].back();
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("desktop: no back handler (Escape already closes it)", () => {
    screenSize.desktop = true;
    renderDialog();
    expect(FakeWatcher.all).toHaveLength(0);
  });
});

describe("a guarded form", () => {
  it("asks before Escape throws away what was typed, and only then", async () => {
    const user = userEvent.setup();
    const close = vi.fn();
    render(
      <ResponsiveDialog guard open onOpenChange={close} title="New person">
        <input aria-label="Full name" />
      </ResponsiveDialog>,
    );
    await user.type(screen.getByLabelText("Full name"), "Sami");
    await user.keyboard("{Escape}");
    expect(close).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Full name")).toHaveValue("Sami");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(close).toHaveBeenCalledWith(false);
  });
});

it("gives the focus back to what opened it, even past an autoFocus field", async () => {
  screenSize.desktop = true;
  const user = userEvent.setup();
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open it</button>
        <ResponsiveDialog open={open} onOpenChange={setOpen} title="Form">
          <input autoFocus aria-label="Field" />
        </ResponsiveDialog>
      </>
    );
  }
  render(<Page />);
  await user.click(screen.getByRole("button", { name: "Open it" }));
  expect(screen.getByLabelText("Field")).toHaveFocus();
  await user.keyboard("{Escape}");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Open it" })).toHaveFocus(),
  );
  screenSize.desktop = false;
});

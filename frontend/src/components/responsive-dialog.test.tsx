import { render, screen } from "@testing-library/react";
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

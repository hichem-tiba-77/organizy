import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "./confirm-dialog";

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
  (window as unknown as { CloseWatcher: unknown }).CloseWatcher = FakeWatcher;
});
afterEach(() => {
  FakeWatcher.all = [];
  delete (window as unknown as { CloseWatcher?: unknown }).CloseWatcher;
});

function renderDialog(
  props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {},
) {
  const onOpenChange = vi.fn();
  const onConfirm = vi.fn();
  const utils = render(
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Delete space?"
      description="This deletes 3 tasks."
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onOpenChange, onConfirm, ...utils };
}

describe("ConfirmDialog", () => {
  it("shows the question and what will be lost", () => {
    renderDialog();
    const dialog = screen.getByRole("alertdialog", { name: "Delete space?" });
    expect(dialog).toHaveAccessibleDescription("This deletes 3 tasks.");
  });

  it("confirm runs onConfirm and leaves closing to the caller", async () => {
    const { onConfirm, onOpenChange } = renderDialog({
      confirmLabel: "Delete forever",
    });
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Delete forever" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Cancel closes without confirming", async () => {
    const { onConfirm, onOpenChange } = renderDialog();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("while pending, confirm is disabled (no double delete)", () => {
    renderDialog({ pending: true });
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("Android Back closes it, like Cancel", () => {
    const { onOpenChange, onConfirm } = renderDialog();
    expect(FakeWatcher.all).toHaveLength(1);
    FakeWatcher.all[0].back();
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("once closed, Back goes back to the page", () => {
    const { rerender, onOpenChange } = renderDialog();
    rerender(
      <ConfirmDialog
        open={false}
        onOpenChange={onOpenChange}
        title="Delete space?"
        description="This deletes 3 tasks."
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(FakeWatcher.all[0].destroyed).toBe(true);
  });
});

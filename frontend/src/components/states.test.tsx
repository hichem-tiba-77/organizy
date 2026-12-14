import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Inbox } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { EmptyState, InlineError, SkeletonList } from "./states";

describe("EmptyState", () => {
  it("shows its line, hint and action", () => {
    render(
      <EmptyState
        icon={Inbox}
        title="No ideas yet"
        hint="Capture one above."
        action={<button type="button">New idea</button>}
      />,
    );
    expect(screen.getByText("No ideas yet")).toBeVisible();
    expect(screen.getByText("Capture one above.")).toBeVisible();
    expect(screen.getByRole("button", { name: "New idea" })).toBeVisible();
  });

  it("keeps the icon out of the accessibility tree", () => {
    const { container } = render(<EmptyState icon={Inbox} title="Nothing" />);
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});

describe("InlineError", () => {
  it("announces what failed to load", () => {
    render(<InlineError what="Spaces" onRetry={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Spaces didn’t load.");
  });

  it("Try again calls onRetry once", async () => {
    const onRetry = vi.fn();
    render(<InlineError what="Spaces" onRetry={onRetry} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("SkeletonList", () => {
  it("is one Loading status for screen readers, not a pile of boxes", () => {
    render(<SkeletonList count={4} />);
    const status = screen.getByRole("status", { name: "Loading" });
    expect(status.children).toHaveLength(4);
    for (const card of status.children)
      expect(card).toHaveAttribute("aria-hidden", "true");
  });
});

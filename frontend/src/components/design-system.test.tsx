import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Avatar, initials } from "./avatar";
import { DueChip, StatusPill } from "./pills";
import { ProgressBar } from "./progress";

describe("design system components", () => {
  it("DueChip marks overdue dates for screen readers", () => {
    render(<DueChip due="2026-12-08" today="2026-12-10" />);
    expect(screen.getByText("2 d ago")).toBeInTheDocument();
    expect(screen.getByText("(overdue)")).toBeInTheDocument();
  });

  it("DueChip does not flag a done task as overdue", () => {
    render(<DueChip due="2026-12-08" today="2026-12-10" done />);
    expect(screen.queryByText("(overdue)")).not.toBeInTheDocument();
  });

  it("ProgressBar clamps and exposes its value", () => {
    render(<ProgressBar value={130} label="Task progress" />);
    expect(
      screen.getByRole("progressbar", { name: "Task progress" }),
    ).toHaveAttribute("aria-valuenow", "100");
  });

  it("StatusPill shows a readable label", () => {
    render(<StatusPill status="in_progress" />);
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });

  it("Avatar falls back to initials", () => {
    expect(initials("Ada  Lovelace Example")).toBe("AE");
    render(<Avatar name="Sam Roe" />);
    expect(screen.getByRole("img", { name: "Sam Roe" })).toHaveTextContent(
      "SR",
    );
  });
});

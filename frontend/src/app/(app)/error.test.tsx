import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import AppError from "./error";

describe("AppError (a screen crashed)", () => {
  it("says what happened, calmly", () => {
    render(<AppError error={new Error("boom")} reset={vi.fn()} />);
    expect(screen.getByText("This screen hit a problem")).toBeVisible();
    // The raw error message is not shown to the user.
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
  });

  it("Try again calls reset", async () => {
    const reset = vi.fn();
    render(<AppError error={new Error("boom")} reset={reset} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it("offers a way Home", () => {
    render(<AppError error={new Error("boom")} reset={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Go Home" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

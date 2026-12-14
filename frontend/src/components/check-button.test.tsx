import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CheckButton } from "./check-button";

describe("CheckButton", () => {
  it("is a named checkbox that reports its state", () => {
    render(
      <CheckButton checked label="Done: Book the room" onChange={vi.fn()} />,
    );
    expect(
      screen.getByRole("checkbox", { name: "Done: Book the room" }),
    ).toBeChecked();
  });

  it("a tap asks for the opposite state", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <CheckButton checked={false} label="Done" onChange={onChange} />,
    );
    await user.click(screen.getByRole("checkbox", { name: "Done" }));
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<CheckButton checked label="Done" onChange={onChange} />);
    await user.click(screen.getByRole("checkbox", { name: "Done" }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("checking does not also open the card it sits on", async () => {
    const openCard = vi.fn();
    render(
      <div onClick={openCard}>
        <CheckButton checked={false} label="Done" onChange={vi.fn()} />
      </div>,
    );
    await userEvent.setup().click(screen.getByRole("checkbox"));
    expect(openCard).not.toHaveBeenCalled();
  });

  it("does nothing while disabled", async () => {
    const onChange = vi.fn();
    render(
      <CheckButton checked={false} label="Done" onChange={onChange} disabled />,
    );
    await userEvent.setup().click(screen.getByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

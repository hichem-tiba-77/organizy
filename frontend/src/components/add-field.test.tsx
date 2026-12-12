import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { AddField } from "./add-field";

function Harness({
  onSubmit,
  onCancel,
}: {
  onSubmit: (v: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState("");
  return (
    <AddField
      value={value}
      onChange={setValue}
      onSubmit={(v) => {
        onSubmit(v);
        setValue("");
      }}
      onCancel={onCancel}
      label="New task title"
    />
  );
}

describe("AddField", () => {
  it("has a visible Add button, disabled until there is text", () => {
    render(<Harness onSubmit={() => {}} />);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("New task title"), {
      target: { value: "  " },
    });
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("the Add button submits the trimmed text and keeps the field focused", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const field = screen.getByLabelText("New task title");
    fireEvent.change(field, { target: { value: "  Book the room " } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onSubmit).toHaveBeenCalledWith("Book the room");
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
  });

  it("Enter still works", () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    const field = screen.getByLabelText("New task title");
    fireEvent.change(field, { target: { value: "Poster" } });
    fireEvent.submit(field.closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("Poster");
  });

  it("Cancel and Escape close it; no Cancel when there is nothing to close", () => {
    const onCancel = vi.fn();
    const { unmount } = render(
      <Harness onSubmit={() => {}} onCancel={onCancel} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.keyDown(screen.getByLabelText("New task title"), {
      key: "Escape",
    });
    expect(onCancel).toHaveBeenCalledTimes(2);
    unmount();
    render(<Harness onSubmit={() => {}} />);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });
});

describe("AddField blur", () => {
  it("moving to its own buttons (Tab to Cancel) is not leaving the field", () => {
    const onBlur = vi.fn();
    render(
      <AddField
        value="Draft"
        onChange={() => {}}
        onSubmit={() => {}}
        onCancel={() => {}}
        onBlur={onBlur}
        label="Department name"
        submitAriaLabel="Save department name"
      />,
    );
    const field = screen.getByLabelText("Department name");
    fireEvent.blur(field, {
      relatedTarget: screen.getByRole("button", { name: "Cancel" }),
    });
    expect(onBlur).not.toHaveBeenCalled();
    fireEvent.blur(field, { relatedTarget: null });
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("no second add while saving", () => {
    const onSubmit = vi.fn();
    render(
      <AddField
        value="Design"
        onChange={() => {}}
        onSubmit={onSubmit}
        pending
        label="New department name"
        submitAriaLabel="Add department"
      />,
    );
    expect(
      screen.getByRole("button", { name: "Add department" }),
    ).toBeDisabled();
    fireEvent.submit(
      screen.getByLabelText("New department name").closest("form")!,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("AddField with a slow save", () => {
  it("a double tap adds once while the save is in flight", async () => {
    let finish!: () => void;
    const onSubmit = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    render(
      <AddField
        value="Design"
        onChange={() => {}}
        onSubmit={onSubmit}
        label="New department name"
        submitAriaLabel="Add department"
      />,
    );
    const button = screen.getByRole("button", { name: "Add department" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => finish());
    expect(button).not.toBeDisabled();
  });
});

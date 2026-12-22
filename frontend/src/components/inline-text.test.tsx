import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { InlineText } from "./inline-text";

function setup(props: Partial<React.ComponentProps<typeof InlineText>> = {}) {
  const onSave = vi.fn();
  const user = userEvent.setup();
  render(
    <>
      <InlineText
        value="Book the room"
        label="Title"
        onSave={onSave}
        {...props}
      />
      <button type="button">Elsewhere</button>
    </>,
  );
  return { onSave, user };
}

async function startEditing(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /^Title: .*Edit$/ }));
  return screen.getByRole("textbox", { name: "Title" });
}

describe("InlineText", () => {
  it("shows the value as a button that opens an input with that value", async () => {
    const { user } = setup();
    expect(
      screen.getByRole("button", { name: "Title: Book the room. Edit" }),
    ).toHaveTextContent("Book the room");
    expect(await startEditing(user)).toHaveValue("Book the room");
  });

  it("Enter saves the trimmed text and leaves edit mode", async () => {
    const { onSave, user } = setup();
    const input = await startEditing(user);
    await user.clear(input);
    await user.type(input, "  Book the big room  {Enter}");
    expect(onSave).toHaveBeenCalledExactlyOnceWith("Book the big room");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("Escape cancels: nothing is saved and the old text is back", async () => {
    const { onSave, user } = setup();
    const input = await startEditing(user);
    await user.clear(input);
    await user.type(input, "Something else{Escape}");
    expect(onSave).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Title: Book the room. Edit" }),
    ).toBeInTheDocument();
  });

  it("an emptied title is not saved", async () => {
    const { onSave, user } = setup();
    const input = await startEditing(user);
    await user.clear(input);
    await user.type(input, "   {Enter}");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("an emptied note is saved when allowEmpty is on", async () => {
    const { onSave, user } = setup({ allowEmpty: true });
    const input = await startEditing(user);
    await user.clear(input);
    await user.keyboard("{Enter}");
    expect(onSave).toHaveBeenCalledExactlyOnceWith("");
  });

  it("leaving the field saves a change, but not an unchanged value", async () => {
    const { onSave, user } = setup();
    // jsdom's select() does not focus the input as Chrome's does: focus it.
    await user.click(await startEditing(user));
    await user.tab();
    expect(onSave).not.toHaveBeenCalled();
    const input = await startEditing(user);
    await user.type(input, "!");
    await user.tab();
    expect(onSave).toHaveBeenCalledExactlyOnceWith("Book the room!");
  });

  it("multiline: Enter adds a line, Ctrl+Enter saves", async () => {
    const { onSave, user } = setup({ multiline: true, value: "Line one" });
    const input = await startEditing(user);
    await user.type(input, "{End}{Enter}Line two");
    expect(onSave).not.toHaveBeenCalled();
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onSave).toHaveBeenCalledExactlyOnceWith("Line one\nLine two");
  });

  it("saves what was typed when the panel closes without a blur (Android Back)", async () => {
    const onSave = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(
      <InlineText value="Old" label="Notes" onSave={onSave} />,
    );
    await user.click(screen.getByRole("button"));
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "New");
    unmount();
    expect(onSave).toHaveBeenCalledExactlyOnceWith("New");
  });
});

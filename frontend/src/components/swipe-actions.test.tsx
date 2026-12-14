import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Check, Pin } from "lucide-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SwipeActions } from "./swipe-actions";

// The swipe maths is covered in lib/swipe.test.ts; here, the component around
// it. Dragging itself needs real layout, so it is left to the e2e tests.

const screenSize = vi.hoisted(() => ({ desktop: false }));
vi.mock("@/hooks/use-media-query", () => ({
  useIsDesktop: () => screenSize.desktop,
  useMediaQuery: () => false,
}));

const HINT_KEY = "organizy:swipe-hint";

beforeEach(() => {
  screenSize.desktop = false;
  localStorage.setItem(HINT_KEY, "1"); // the hint has no part in most tests
});
afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

function renderRow() {
  const done = vi.fn();
  const pin = vi.fn();
  const openCard = vi.fn();
  render(
    <SwipeActions
      right={{ label: "Done", icon: Check, onAction: done }}
      left={[{ label: "Pin to today", icon: Pin, onAction: pin }]}
    >
      <button type="button" onClick={openCard}>
        Book the room
      </button>
    </SwipeActions>,
  );
  return { done, pin, openCard };
}

const pinButton = () =>
  screen.getByRole("button", { name: "Pin to today", hidden: true });

describe("SwipeActions", () => {
  it("desktop: just the card, no swipe actions rendered", () => {
    screenSize.desktop = true;
    renderRow();
    expect(screen.getByRole("button", { name: "Book the room" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Pin to today", hidden: true }),
    ).not.toBeInTheDocument();
  });

  it("phone, closed: the actions are out of reach for screen readers and Tab", () => {
    renderRow();
    expect(
      screen.queryByRole("button", { name: "Pin to today" }),
    ).not.toBeInTheDocument();
    expect(pinButton()).toHaveAttribute("tabindex", "-1");
  });

  it("a plain tap on the card still opens the card", async () => {
    const { openCard, done } = renderRow();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Book the room" }));
    expect(openCard).toHaveBeenCalledOnce();
    expect(done).not.toHaveBeenCalled();
  });

  it("a finger tap on an action runs it once, even with the click after it", async () => {
    const { pin } = renderRow();
    const user = userEvent.setup();
    // pointerdown, pointerup, then the compatibility click, as on Android.
    await user.pointer([
      { keys: "[TouchA>]", target: pinButton() },
      { keys: "[/TouchA]", target: pinButton() },
    ]);
    expect(pin).toHaveBeenCalledOnce();
  });

  it("a finger that slides off the action does not run it", () => {
    const { pin } = renderRow();
    fireEvent.pointerDown(pinButton(), {
      pointerType: "touch",
      clientX: 10,
      clientY: 10,
    });
    // Android sends pointerup but no click when the finger moved.
    fireEvent.pointerUp(pinButton(), {
      pointerType: "touch",
      clientX: 60,
      clientY: 10,
    });
    expect(pin).not.toHaveBeenCalled();
  });

  it("a mouse click on an action runs it once", async () => {
    const { pin } = renderRow();
    await userEvent.setup().click(pinButton());
    expect(pin).toHaveBeenCalledOnce();
  });

  it("the peek hint is marked as played for this device", () => {
    localStorage.removeItem(HINT_KEY);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    renderRow();
    expect(localStorage.getItem(HINT_KEY)).toBeNull();
    vi.advanceTimersByTime(1200);
    expect(localStorage.getItem(HINT_KEY)).toBe("1");
  });
});

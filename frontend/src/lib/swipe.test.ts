import { describe, expect, it } from "vitest";

import { isTap, swipeOutcome } from "./swipe";

const card = { width: 380, canRight: true, canOpen: true };

describe("swipeOutcome (decision 29: right = done, left = reveal actions)", () => {
  it("a long swipe right does the right action", () => {
    expect(swipeOutcome(140, 0, card)).toBe("right");
  });

  it("a short, fast flick right does it too", () => {
    expect(swipeOutcome(60, 900, card)).toBe("right");
  });

  it("a short slow drag springs back", () => {
    expect(swipeOutcome(60, 100, card)).toBe("close");
    expect(swipeOutcome(-30, -100, card)).toBe("close");
  });

  it("swiping left far enough (or flicking) opens the actions", () => {
    expect(swipeOutcome(-70, 0, card)).toBe("open");
    expect(swipeOutcome(-30, -700, card)).toBe("open");
  });

  it("never does what the card doesn't offer", () => {
    expect(swipeOutcome(200, 0, { ...card, canRight: false })).toBe("close");
    expect(swipeOutcome(-200, 0, { ...card, canOpen: false })).toBe("close");
  });

  it("the right threshold scales down on narrow cards", () => {
    expect(swipeOutcome(110, 0, { ...card, width: 300 })).toBe("right");
    expect(swipeOutcome(110, 0, { ...card, width: 412 })).toBe("close");
  });

  it("an open row closes with a flick or a drag right, and never fires Done", () => {
    const open = { ...card, open: true };
    expect(swipeOutcome(50, 400, open)).toBe("close");
    expect(swipeOutcome(60, 0, open)).toBe("close");
    expect(swipeOutcome(300, 2000, open)).toBe("close");
    expect(swipeOutcome(-10, 0, open)).toBe("open");
  });

  it("a drag locked to vertical (scrolling) does nothing", () => {
    expect(swipeOutcome(200, 900, { ...card, vertical: true })).toBe("close");
  });
});

describe("isTap", () => {
  const down = { x: 100, y: 200, t: 1000 };
  it("a quick touch that stays put is a tap", () => {
    expect(isTap(down, { x: 104, y: 203, t: 1120 })).toBe(true);
  });
  it("a slide off the button is not", () => {
    expect(isTap(down, { x: 140, y: 200, t: 1100 })).toBe(false);
  });
  it("a long press is not", () => {
    expect(isTap(down, { x: 100, y: 200, t: 1700 })).toBe(false);
  });
});

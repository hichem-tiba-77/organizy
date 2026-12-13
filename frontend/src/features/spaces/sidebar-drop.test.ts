import { describe, expect, it } from "vitest";

import { pointerOf } from "./sidebar-drop";

describe("pointerOf", () => {
  it("adds the drag delta to where the mouse went down", () => {
    const down = { clientX: 300, clientY: 200 } as unknown as Event;
    expect(pointerOf(down, { x: -150, y: 40 })).toEqual({ x: 150, y: 240 });
  });

  it("reads the first touch for touch starts", () => {
    const touch = {
      touches: [{ clientX: 10, clientY: 20 }],
    } as unknown as Event;
    expect(pointerOf(touch, { x: 5, y: 5 })).toEqual({ x: 15, y: 25 });
  });

  it("gives null without a pointer (keyboard drag)", () => {
    expect(
      pointerOf({ key: "Space" } as unknown as Event, { x: 0, y: 0 }),
    ).toBeNull();
    expect(pointerOf(null, { x: 0, y: 0 })).toBeNull();
  });
});

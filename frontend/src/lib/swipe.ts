// Decision 29: on phone, swipe a task card right = done, left = reveal
// "Pin to today" and "Move". Pure, so the thresholds are tested.

export type SwipeOutcome = "right" | "open" | "close";

/** Past this, letting go does the right action (haptic tick, stronger cue). */
export const rightThreshold = (width: number) => Math.min(120, width * 0.35);

/**
 * Where a released swipe goes, from the finger's offset (px, from where the
 * drag started) and velocity (px/s). `open`: the actions were showing.
 * `vertical`: the drag locked to vertical (the user was scrolling).
 */
export function swipeOutcome(
  offset: number,
  velocity: number,
  {
    width,
    canRight,
    canOpen,
    open = false,
    vertical = false,
  }: {
    width: number;
    canRight: boolean;
    canOpen: boolean;
    open?: boolean;
    vertical?: boolean;
  },
): SwipeOutcome {
  if (vertical) return open ? "open" : "close";
  if (open) {
    // Any move right (or a flick) closes; Done never fires from an open row.
    if (offset > 40 || velocity > 300) return "close";
    return canOpen ? "open" : "close";
  }
  if (
    canRight &&
    offset > 0 &&
    (offset >= rightThreshold(width) || (offset > 48 && velocity > 500))
  )
    return "right";
  if (canOpen && offset < 0 && (offset <= -56 || velocity < -500))
    return "open";
  return "close";
}

/**
 * A finger on a swipe action counts as a tap only if it stayed put and let go
 * soon: a long press or a slide off the button must not run the action
 * (Android sends pointerup, but no click, for those).
 */
export function isTap(
  down: { x: number; y: number; t: number },
  up: { x: number; y: number; t: number },
): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) < 10 && up.t - down.t < 500;
}

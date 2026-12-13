/**
 * Desktop: drop a board card on a space in the sidebar to move it there.
 * The sidebar is outside the board's dnd-kit context, so its rows are found by
 * position: each carries data-space-drop (the space id) and data-space-name.
 */

type Point = { x: number; y: number };

/** Where the pointer is now: where the drag started plus dnd-kit's delta. */
export function pointerOf(start: Event | null, delta: Point): Point | null {
  if (!start) return null;
  const e = start as Partial<MouseEvent> & { touches?: ArrayLike<Touch> };
  const origin =
    typeof e.clientX === "number"
      ? { x: e.clientX, y: e.clientY ?? 0 }
      : e.touches?.[0]
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null;
  return origin ? { x: origin.x + delta.x, y: origin.y + delta.y } : null;
}

/** The sidebar space row under the point, unless it's the space we're in. */
export function spaceDropAt(
  point: Point,
  currentSpaceId: string,
): HTMLElement | null {
  // elementsFromPoint, not elementFromPoint: the drag overlay is on top.
  for (const el of document.elementsFromPoint(point.x, point.y)) {
    const row = el.closest<HTMLElement>("[data-space-drop]");
    if (row) return row.dataset.spaceDrop === currentSpaceId ? null : row;
  }
  return null;
}

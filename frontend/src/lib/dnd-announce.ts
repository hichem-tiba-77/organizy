import type { Announcements } from "@dnd-kit/core";

/** What a screen reader hears while sorting: names, never ids. */
export const sayNames = (
  nameOf: (id: string | number) => string,
): Announcements => ({
  onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
  onDragOver: ({ active, over }) =>
    over
      ? `${nameOf(active.id)} is at the place of ${nameOf(over.id)}.`
      : undefined,
  onDragEnd: ({ active, over }) =>
    over
      ? `${nameOf(active.id)} moved to the place of ${nameOf(over.id)}.`
      : `${nameOf(active.id)} put back.`,
  onDragCancel: ({ active }) => `Moving ${nameOf(active.id)} cancelled.`,
});

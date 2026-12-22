/** Pure helpers for the Spaces pages. */

import type { SpaceDeletePreview } from "@/lib/api";

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * The lines of the "Delete space forever?" dialog. openIdeas is what the page
 * shows: the count also includes archived and converted ideas, so say so
 * instead of a number that seems wrong.
 */
export function deleteSummary(
  p: SpaceDeletePreview,
  openIdeas: number | undefined,
): string[] {
  const lines: string[] = [];
  if (p.tasks > 0) {
    lines.push(
      p.steps > 0
        ? `${plural(p.tasks, "task")} and ${p.tasks === 1 ? "its" : "their"} ${plural(p.steps, "step")} deleted`
        : `${plural(p.tasks, "task")} deleted`,
    );
  }
  if (p.ideas > 0) {
    const hidden = openIdeas === undefined ? 0 : p.ideas - openIdeas;
    lines.push(
      hidden > 0
        ? `${plural(p.ideas, "idea")} deleted, ${hidden} of them archived or converted`
        : `${plural(p.ideas, "idea")} deleted`,
    );
  }
  if (p.departments > 0)
    lines.push(`${plural(p.departments, "department")} deleted`);
  if (p.events_unlinked > 0)
    lines.push(`${plural(p.events_unlinked, "event")} kept, unlinked`);
  if (p.people_unlinked > 0)
    lines.push(
      `${p.people_unlinked === 1 ? "1 person" : `${p.people_unlinked} people`} kept, unlinked`,
    );
  return lines.length > 0 ? lines : ["Nothing inside: just the space"];
}

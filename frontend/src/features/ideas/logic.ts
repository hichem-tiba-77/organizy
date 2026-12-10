// Pure helpers for the Ideas page: the URL filter and optimistic list edits.
import type { Idea } from "@/lib/api";

export type IdeaFilter = {
  status: "open" | "archived";
  space_id?: string;
  inbox?: boolean;
};

/** ?space=<id> | ?space=inbox | ?view=archived → the list's API filter. */
export function filterFromParams(params: URLSearchParams): IdeaFilter {
  if (params.get("view") === "archived") return { status: "archived" };
  const space = params.get("space");
  if (space === "inbox") return { status: "open", inbox: true };
  if (space) return { status: "open", space_id: space };
  return { status: "open" };
}

/** Would the server list this idea under `filter`? */
export function matchesFilter(idea: Idea, filter: IdeaFilter): boolean {
  if (idea.status !== filter.status) return false;
  if (filter.space_id) return idea.space_id === filter.space_id;
  if (filter.inbox) return idea.space_id === null;
  return true;
}

/** Newest first, like the server's list (created_at desc, then id). */
const newestFirst = (a: Idea, b: Idea) =>
  b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);

/** A list without one idea. */
export function removeIdea(list: Idea[], id: string): Idea[] {
  return list.filter((i) => i.id !== id);
}

/**
 * A list with `idea` where it belongs: replaced, inserted in order, or taken
 * out when it no longer fits the list's filter. Only that idea changes, so an
 * Undo never brings back (or hides) another idea's pending change.
 */
export function placeIdea(
  list: Idea[],
  filter: IdeaFilter,
  idea: Idea,
): Idea[] {
  const rest = removeIdea(list, idea.id);
  return matchesFilter(idea, filter) ? [...rest, idea].sort(newestFirst) : rest;
}

/** Deal items across `n` columns in reading order (masonry left to right). */
export function toColumns<T>(items: T[], n: number): T[][] {
  const columns: T[][] = Array.from({ length: n }, () => []);
  items.forEach((item, i) => columns[i % n].push(item));
  return columns;
}

/** First line of a text, shortened: for labels. */
export function snippet(text: string, max = 40): string {
  const line = text.split("\n")[0].trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

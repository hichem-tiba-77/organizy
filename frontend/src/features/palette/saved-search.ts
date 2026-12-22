// Search without the server (decision 41): a plain "contains" over what is
// saved on the device. The real search is fuzzy and knows everything.
import type { QueryClient } from "@tanstack/react-query";

import type {
  Agenda,
  Idea,
  PersonCard,
  Space,
  Task,
  TaskDetail,
} from "@/lib/api";
import { qk } from "@/lib/query";

import type { SearchHit, SearchOut } from "./api";

const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export function searchSaved(
  queryClient: QueryClient,
  q: string,
  limit = 5,
): SearchOut {
  const needle = fold(q);
  const all = <T>(key: readonly unknown[]) =>
    queryClient
      .getQueriesData<T>({ queryKey: key })
      .flatMap(([, data]) => (data ? [data] : []));
  const spaces = all<Space[]>(qk.spacesAll).flat();
  const archived = new Set(
    spaces.filter((s) => s.archived_at).map((s) => s.id),
  );
  /** Matching rows, each once (the same item is in several saved lists). */
  const find = <T extends { id: string }>(
    rows: T[],
    text: (row: T) => (string | null | undefined)[],
    hit: (row: T) => { title: string; subtitle?: string | null },
    space: (row: T) => string | null = () => null,
  ): SearchHit[] =>
    [...new Map(rows.map((r) => [r.id, r])).values()]
      .filter((r) => text(r).some((t) => t && fold(t).includes(needle)))
      .slice(0, limit)
      .map((r) => ({
        id: r.id,
        subtitle: null,
        ...hit(r),
        space_id: space(r),
        archived: archived.has(space(r) ?? ""),
      }));

  return {
    tasks: find<Task>(
      [...all<Task[]>(qk.tasksAll).flat(), ...all<TaskDetail>(qk.taskAll)],
      (t) => [t.title, t.description],
      (t) => ({ title: t.title }),
      (t) => t.space_id,
    ),
    spaces: find(
      spaces,
      (s) => [s.name],
      (s) => ({ title: s.name }),
      (s) => s.id,
    ),
    people: find(
      all<PersonCard[]>(qk.peopleAll).flat(),
      (p) => [p.full_name, p.nickname, p.work?.company, p.work?.role],
      (p) => ({ title: p.full_name, subtitle: p.nickname }),
    ),
    ideas: find(
      all<Idea[]>(qk.ideasAll).flat(),
      (i) => [i.text],
      (i) => ({ title: i.text.split("\n")[0], subtitle: i.status }),
      (i) => i.space_id,
    ),
    events: find(
      all<Agenda>(qk.agendaAll).flatMap((a) => a.events),
      (e) => [e.title, e.location, e.notes],
      (e) => ({ title: e.title, subtitle: e.date }),
      (e) => e.space_id,
    ),
  };
}

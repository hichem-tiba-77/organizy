import {
  onlineManager,
  useIsRestoring,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { IdeaFilters } from "@/features/ideas/api";
import { filterFromParams } from "@/features/ideas/logic";
import { useToday } from "@/features/meta/api";
import type { PeopleFilters } from "@/features/people/api";
import { peopleFilterFromParams } from "@/features/people/logic";
import { useSpaces } from "@/features/spaces/api";
import { api, unwrap, type PersonCard, type Task } from "@/lib/api";
import { useOnline } from "@/lib/connection";
import { addDays } from "@/lib/dates";
import { qk } from "@/lib/query";
import { startServiceWorker } from "@/lib/service-worker";

/** Don't reload what is already fresh enough for offline use. */
const FRESH_MS = 30 * 60_000;
/** People and tasks one by one: many small requests, so less often. */
const DETAIL_FRESH_MS = 12 * 3_600_000;
/** More than anyone has open; keeps a first start short. */
const MAX_DETAILS = 300;

/**
 * Once per app start, while online: load what the main screens need, so they
 * work offline even if they weren't opened (Home, Today, Ideas, People, every
 * space page). Runs a few seconds in, one request at a time, so it never slows
 * the screen being opened. Then each person and open task, so none is blank
 * offline because it was never opened here.
 */
export function useOfflineCopy() {
  const queryClient = useQueryClient();
  const restoring = useIsRestoring();
  const online = useOnline();
  const today = useToday();
  const spaces = useSpaces().data;
  const done = useRef(false);
  const running = useRef(false);

  useEffect(() => {
    if (done.current || restoring || !online || !today || !spaces) return;
    const timer = setTimeout(async () => {
      if (running.current) return;
      running.current = true;
      const save = async <T>(
        queryKey: readonly unknown[],
        queryFn: () => Promise<T>,
        fresh = FRESH_MS,
      ) => {
        const at = queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
        if (Date.now() - at > fresh && onlineManager.isOnline())
          await queryClient.prefetchQuery({ queryKey, queryFn });
      };
      const savePeople = (query: PeopleFilters) =>
        save(qk.people(query), () =>
          unwrap(api.GET("/api/people", { params: { query } })),
        );
      const saveIdeas = (query: IdeaFilters) =>
        save(qk.ideas(query), () =>
          unwrap(api.GET("/api/ideas", { params: { query } })),
        );
      void startServiceWorker();
      await save(qk.dashboard(null), () => unwrap(api.GET("/api/dashboard")));
      // The week's days on Today's strip.
      for (let i = 0; i < 7; i++) {
        const date = addDays(today, i);
        await save(qk.agenda(date), () =>
          unwrap(api.GET("/api/agenda", { params: { query: { date } } })),
        );
      }
      await save([...qk.overview(today), 7], () =>
        unwrap(
          api.GET("/api/agenda/overview", {
            params: { query: { start: today, days: 7 } },
          }),
        ),
      );
      await save(qk.spaces(true), () =>
        unwrap(
          api.GET("/api/spaces", {
            params: { query: { include_archived: true } },
          }),
        ),
      );
      // The same filters as the pages use, or they would look in another list.
      const nothing = new URLSearchParams();
      await savePeople({});
      await savePeople(peopleFilterFromParams(nothing));
      await saveIdeas(filterFromParams(nothing));
      for (const { id } of spaces) {
        const query = { space_id: id };
        await save(qk.space(id), () =>
          unwrap(
            api.GET("/api/spaces/{space_id}", {
              params: { path: { space_id: id } },
            }),
          ),
        );
        await save(qk.tasks(query), () =>
          unwrap(api.GET("/api/tasks", { params: { query } })),
        );
        await save(qk.dashboard(id), () =>
          unwrap(api.GET("/api/dashboard", { params: { query } })),
        );
        await saveIdeas({ space_id: id, status: "open" });
        await savePeople(query);
      }
      const people = queryClient.getQueryData<PersonCard[]>(qk.people({}));
      for (const { id } of (people ?? []).slice(0, MAX_DETAILS))
        await save(
          qk.person(id),
          () =>
            unwrap(
              api.GET("/api/people/{person_id}", {
                params: { path: { person_id: id } },
              }),
            ),
          DETAIL_FRESH_MS,
        );
      const tasks = spaces
        .flatMap(
          ({ id }) =>
            queryClient.getQueryData<Task[]>(qk.tasks({ space_id: id })) ?? [],
        )
        .filter((t) => t.status !== "done");
      for (const { id } of tasks.slice(0, MAX_DETAILS))
        await save(
          qk.task(id),
          () =>
            unwrap(
              api.GET("/api/tasks/{task_id}", {
                params: { path: { task_id: id } },
              }),
            ),
          DETAIL_FRESH_MS,
        );
      running.current = false;
      // Cut off by a lost connection: the rest follows when it is back.
      done.current = onlineManager.isOnline();
    }, 3_000);
    return () => clearTimeout(timer);
  }, [queryClient, restoring, online, today, spaces]);
}

import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import type { IdeaFilters } from "@/features/ideas/api";
import { filterFromParams } from "@/features/ideas/logic";
import { useToday } from "@/features/meta/api";
import type { PeopleFilters } from "@/features/people/api";
import { peopleFilterFromParams } from "@/features/people/logic";
import { useSpaces } from "@/features/spaces/api";
import { api, unwrap } from "@/lib/api";
import { useOnline } from "@/lib/connection";
import { qk } from "@/lib/query";
import { savePage, startServiceWorker } from "@/lib/service-worker";

/** Don't reload what is already fresh enough for offline use. */
const FRESH_MS = 30 * 60_000;

/**
 * Once per app start, while online: load what the main screens need, so they
 * work offline even if they weren't opened (Home, Today, Ideas, People, every
 * space page). Runs a few seconds in, one request at a time, so it never slows
 * the screen being opened. A person's page is saved when it is opened.
 */
export function useOfflineCopy() {
  const queryClient = useQueryClient();
  const restoring = useIsRestoring();
  const online = useOnline();
  const today = useToday();
  const spaces = useSpaces().data;
  const done = useRef(false);
  const pathname = usePathname();

  // A link click only fetches the page's data; a cold start needs its HTML.
  useEffect(() => {
    if (online) void savePage(pathname);
  }, [online, pathname]);

  useEffect(() => {
    if (done.current || restoring || !online || !today || !spaces) return;
    const timer = setTimeout(async () => {
      done.current = true;
      const save = async <T>(
        queryKey: readonly unknown[],
        queryFn: () => Promise<T>,
      ) => {
        const at = queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
        if (Date.now() - at > FRESH_MS)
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
      void startServiceWorker(spaces.map((s) => s.id));
      await save(qk.dashboard(null), () => unwrap(api.GET("/api/dashboard")));
      await save(qk.agenda(today), () =>
        unwrap(api.GET("/api/agenda", { params: { query: { date: today } } })),
      );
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
    }, 3_000);
    return () => clearTimeout(timer);
  }, [queryClient, restoring, online, today, spaces]);
}

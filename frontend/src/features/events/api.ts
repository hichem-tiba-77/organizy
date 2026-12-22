import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";

import { api, unwrap, type Agenda, type EventItem } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { deleteLater } from "@/lib/delete-later";
import { newId } from "@/lib/new-id";
import { forgetRecent } from "@/lib/recent";
import { qk } from "@/lib/query";

export type EventCreate = components["schemas"]["EventCreate"];
export type EventUpdate = components["schemas"]["EventUpdate"];

/** Events show on Today, the date chips, Home's preview and people pages. */
function invalidateEvents(queryClient: QueryClient) {
  for (const key of [
    qk.agendaAll,
    qk.overviewAll,
    qk.dashboardAll,
    qk.eventsAll,
    qk.personAll,
  ]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

const byTime = (a: EventItem, b: EventItem) =>
  a.start_time.localeCompare(b.start_time);

/** Optimistically put/replace/remove an event in its day's agenda. */
async function patchDay(
  queryClient: QueryClient,
  date: string,
  change: (events: EventItem[]) => EventItem[],
) {
  const key = qk.agenda(date);
  await queryClient.cancelQueries({ queryKey: key });
  const before = queryClient.getQueryData<Agenda>(key);
  if (before) {
    queryClient.setQueryData<Agenda>(key, {
      ...before,
      events: change(before.events).sort(byTime),
    });
  }
  return { key, before };
}

type Ctx = { key: readonly unknown[]; before?: Agenda }[];

function rollback(queryClient: QueryClient, ctx?: Ctx) {
  for (const { key, before } of ctx ?? []) {
    if (before) queryClient.setQueryData(key, before);
  }
}

export function useCreateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: EventCreate) => {
      const id = newId();
      return unwrap(api.POST("/api/events", { body: { ...body, id } }), () => {
        const now = new Date().toISOString();
        return {
          id,
          title: body.title,
          date: body.date,
          start_time: body.start_time,
          end_time: body.end_time ?? null,
          location: body.location ?? null,
          notes: body.notes ?? null,
          space_id: body.space_id ?? null,
          person_ids: body.person_ids ?? [],
          created_at: now,
          updated_at: now,
        };
      });
    },
    onSuccess: (event) =>
      queryClient.setQueryData<Agenda>(qk.agenda(event.date), (a) =>
        a ? { ...a, events: [...a.events, event].sort(byTime) } : a,
      ),
    onSettled: () => invalidateEvents(queryClient),
  });
}

/** Edit an event (and its people). Moving it to another day moves it between lists. */
export function useUpdateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      event,
      body,
      personIds,
    }: {
      event: EventItem;
      body: EventUpdate;
      personIds?: string[];
    }) => {
      let saved = await unwrap(
        api.PATCH("/api/events/{event_id}", {
          params: { path: { event_id: event.id } },
          body,
        }),
        () => ({ ...event, ...body }) as EventItem,
      );
      if (personIds) {
        saved = await unwrap(
          api.PUT("/api/events/{event_id}/people", {
            params: { path: { event_id: event.id } },
            body: { person_ids: personIds },
          }),
          () => ({ ...saved, person_ids: personIds }),
        );
      }
      return saved;
    },
    onMutate: async ({ event, body, personIds }) => {
      const next = {
        ...event,
        ...Object.fromEntries(
          Object.entries(body).filter(([, v]) => v !== undefined),
        ),
        person_ids: personIds ?? event.person_ids,
      } as EventItem;
      const ctx: Ctx = [
        await patchDay(queryClient, event.date, (list) =>
          next.date === event.date
            ? list.map((e) => (e.id === event.id ? next : e))
            : list.filter((e) => e.id !== event.id),
        ),
      ];
      if (next.date !== event.date) {
        ctx.push(
          await patchDay(queryClient, next.date, (list) => [...list, next]),
        );
      }
      return ctx;
    },
    onError: (_e, _v, ctx) => rollback(queryClient, ctx),
    onSettled: () => invalidateEvents(queryClient),
  });
}

/** Delete forever (after the confirm dialog). */
/** Delete with Undo (decision 27): gone from every view now, sent after the Undo window. */
export function useDeleteEvent() {
  const queryClient = useQueryClient();
  return (event: { id: string }) =>
    deleteLater({
      queryClient,
      id: event.id,
      what: "event",
      send: () =>
        unwrap(
          api.DELETE("/api/events/{event_id}", {
            params: { path: { event_id: event.id } },
            keepalive: true,
          }),
        ),
      refresh: () => invalidateEvents(queryClient),
      onHide: () => forgetRecent("event", event.id),
    });
}

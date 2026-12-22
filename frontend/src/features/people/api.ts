import {
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";

import { invalidateTaskViews } from "@/features/tasks/api";
import {
  api,
  ApiError,
  unwrap,
  type ContactLog,
  type FamilyEntry,
  type Meta,
  type JobEntry,
  type LogKind,
  type Person,
  type PersonCard,
  type PersonNote,
  type TagEntry,
} from "@/lib/api";
import type { components, operations } from "@/lib/api/schema";
import { deferredDeletes } from "@/lib/deferred";
import { localDate } from "@/lib/dates";
import { newId } from "@/lib/new-id";
import { qk } from "@/lib/query";
import { revertFields } from "@/features/tasks/logic";
import { forgetRecent } from "@/lib/recent";

import { contactProblem, type ContactDraft } from "./logic";
import {
  localLog,
  localNote,
  localPerson,
  showNewPerson,
  showPersonEdit,
} from "./offline";

export type PeopleFilters = NonNullable<
  operations["list_people_api_people_get"]["parameters"]["query"]
>;
export type PersonCreate = components["schemas"]["PersonCreate"];
export type PersonUpdate = components["schemas"]["PersonUpdate"];
export type CustomField = components["schemas"]["CustomField"];

export function usePeople(filters: PeopleFilters = {}) {
  return useQuery({
    queryKey: qk.people(filters),
    queryFn: () =>
      unwrap(api.GET("/api/people", { params: { query: filters } })),
  });
}

/** id -> person card, for avatars on task cards. */
export function usePeopleMap(): Map<string, PersonCard> {
  const { data } = usePeople();
  return useMemo(() => new Map((data ?? []).map((p) => [p.id, p])), [data]);
}

/** Log and note ids waiting out their Undo window: hidden even if a refetch returns them. */
const hiddenLogs = new Set<string>();
const hiddenNotes = new Set<string>();

/** `enabled: false` while deleting, so removing it from the cache doesn't refetch it. */
export function usePerson(id: string, enabled = true) {
  return useQuery({
    queryKey: qk.person(id),
    enabled,
    select: (p: Person) =>
      p.contact_logs.some((l) => hiddenLogs.has(l.id)) ||
      p.notes.some((n) => hiddenNotes.has(n.id))
        ? {
            ...p,
            contact_logs: p.contact_logs.filter((l) => !hiddenLogs.has(l.id)),
            notes: p.notes.filter((n) => !hiddenNotes.has(n.id)),
          }
        : p,
    queryFn: () =>
      unwrap(
        api.GET("/api/people/{person_id}", {
          params: { path: { person_id: id } },
        }),
      ),
  });
}

export function useTagSuggestions(kind: TagEntry["kind"] | undefined) {
  return useQuery({
    queryKey: qk.tags(kind),
    queryFn: () =>
      unwrap(
        api.GET("/api/people/tags", {
          params: { query: kind ? { kind } : {} },
        }),
      ),
    staleTime: 60_000,
  });
}

/** People appear in the list, birthdays (Home, Today), task and event avatars. */
function invalidatePeople(queryClient: QueryClient) {
  for (const key of [qk.peopleAll, qk.dashboardAll, qk.agendaAll, qk.tagsAll]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

const scopeOf = (id: string) => ({ id: `person-${id}` });
/** Every write to one person: they run in order (scope) and share this key. */
const writeKey = (id: string) => ["person-write", id] as const;

/**
 * After a write: take the server's profile and refresh the lists, but only if
 * it's the last write in flight for this person. An earlier response doesn't
 * know about the later optimistic changes and would briefly undo them (and the
 * next list built from that cache would drop them for good).
 */
function lastWrite(queryClient: QueryClient, id: string) {
  return queryClient.isMutating({ mutationKey: writeKey(id) }) <= 1;
}
function settle(queryClient: QueryClient, id: string, person?: Person) {
  if (!lastWrite(queryClient, id)) return;
  if (person) queryClient.setQueryData(qk.person(id), person);
  else void queryClient.invalidateQueries({ queryKey: qk.person(id) });
  invalidatePeople(queryClient);
}

/**
 * Optimistically edit the cached profile; returns the rollback. The rollback
 * reverts only the fields this write changed, and only while they still hold
 * its values (like tasks/api.ts), so a failed write never undoes another one
 * made meanwhile. Values are read back from the cache: structural sharing keeps
 * unchanged fields identical, so "changed" is an identity check.
 */
async function patchPerson(
  queryClient: QueryClient,
  id: string,
  patch: (p: Person) => Person,
) {
  const key = qk.person(id);
  await queryClient.cancelQueries({ queryKey: key });
  const before = queryClient.getQueryData<Person>(key);
  if (!before) return () => {};
  queryClient.setQueryData(key, patch(before));
  const after = queryClient.getQueryData<Person>(key) ?? before;
  const changed = (Object.keys(after) as (keyof Person)[]).filter(
    (k) => !Object.is(before[k], after[k]),
  );
  const pick = (p: Person) =>
    Object.fromEntries(changed.map((k) => [k, p[k]])) as Partial<Person>;
  const was = pick(before);
  const set = pick(after);
  return () =>
    queryClient.setQueryData<Person>(key, (now) =>
      now ? revertFields(now, was, set) : now,
    );
}

type Rollback = { rollback?: () => void };

/** Before sending: see contactProblem. Rejects like a refused request. */
function checkContacts(contacts: Pick<ContactDraft, "kind" | "value">[]) {
  const problem = contactProblem(contacts);
  if (problem) throw new ApiError(422, problem);
}

export function useCreatePerson() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: PersonCreate) => {
      checkContacts(body.contacts ?? []);
      const id = newId();
      return unwrap(api.POST("/api/people", { body: { ...body, id } }), () => {
        const local = localPerson(
          id,
          body,
          queryClient.getQueryData<Meta>(qk.meta)?.today,
        );
        showNewPerson(queryClient, local);
        return local;
      });
    },
    onSuccess: (person) =>
      queryClient.setQueryData(qk.person(person.id), person),
    onSettled: () => invalidatePeople(queryClient),
  });
}

/**
 * Name, nickname, birthday. Text fields show at once; a birthday waits
 * for the server (its next date and age are computed there).
 */
export function useUpdatePerson(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: (body: PersonUpdate) =>
      unwrap(
        api.PATCH("/api/people/{person_id}", {
          params: { path: { person_id: id } },
          body,
        }),
        () => showPersonEdit(queryClient, id, body) as Person,
      ),
    onMutate: async (body): Promise<Rollback> => {
      const { birthday: _skip, ...text } = body;
      void _skip;
      return {
        rollback: await patchPerson(queryClient, id, (p) => ({
          ...p,
          ...(text as Partial<Person>),
        })),
      };
    },
    onError: (_e, _v, ctx) => {
      ctx?.rollback?.();
      settle(queryClient, id);
    },
    onSuccess: (person) => settle(queryClient, id, person),
  });
}

type Collections = {
  contacts: ContactDraft[];
  family: FamilyEntry[];
  jobs: JobEntry[];
  tags: TagEntry[];
  "custom-fields": CustomField[];
  spaces: string[];
};

/** Replace one of the small lists (decision: whole-list PUT, atomic). */
export function useReplace<K extends keyof Collections>(id: string, kind: K) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: async (items: Collections[K]) => {
      const path = { params: { path: { person_id: id } } };
      const queued = () => showPersonEdit(queryClient, id) as Person;
      if (kind === "contacts") checkContacts(items as ContactDraft[]);
      switch (kind) {
        case "contacts":
          return unwrap(
            api.PUT("/api/people/{person_id}/contacts", {
              ...path,
              body: { contacts: items as ContactDraft[] },
            }),
            queued,
          );
        case "family":
          return unwrap(
            api.PUT("/api/people/{person_id}/family", {
              ...path,
              body: { family: items as FamilyEntry[] },
            }),
            queued,
          );
        case "jobs":
          return unwrap(
            api.PUT("/api/people/{person_id}/jobs", {
              ...path,
              body: { jobs: items as JobEntry[] },
            }),
            queued,
          );
        case "tags":
          return unwrap(
            api.PUT("/api/people/{person_id}/tags", {
              ...path,
              body: { tags: items as TagEntry[] },
            }),
            queued,
          );
        case "custom-fields":
          return unwrap(
            api.PUT("/api/people/{person_id}/custom-fields", {
              ...path,
              body: { custom_fields: items as CustomField[] },
            }),
            queued,
          );
        default:
          return unwrap(
            api.PUT("/api/people/{person_id}/spaces", {
              ...path,
              body: { space_ids: items as string[] },
            }),
            queued,
          );
      }
    },
    onMutate: async (items): Promise<Rollback> => ({
      rollback: await patchPerson(queryClient, id, (p) => {
        switch (kind) {
          case "contacts":
            return {
              ...p,
              // The normalized phone comes back from the server.
              contacts: (items as ContactDraft[]).map((c) => ({
                ...c,
                // A profile is shown (and linked) by its bare name.
                value: ["phone", "email", "website"].includes(c.kind)
                  ? c.value
                  : c.value.replace(/^@/, ""),
                value_e164:
                  p.contacts.find((o) => o.value === c.value)?.value_e164 ??
                  null,
              })),
            };
          case "family":
            return { ...p, family: items as FamilyEntry[] };
          // The server sorts jobs (current first): its order comes back.
          case "jobs":
            return { ...p, jobs: items as JobEntry[] };
          case "tags":
            return { ...p, tags: items as TagEntry[] };
          case "custom-fields":
            return { ...p, custom_fields: items as CustomField[] };
          default:
            return { ...p, space_ids: items as string[] };
        }
      }),
    }),
    onError: (_e, _v, ctx) => {
      ctx?.rollback?.();
      settle(queryClient, id);
    },
    onSuccess: (person) => settle(queryClient, id, person),
    onSettled: () => {
      // Other profiles show "Best friend of …" back-links from this list.
      if (kind === "family") invalidateOtherProfiles(queryClient, id);
    },
  });
}

/** Every cached profile but this one (its own data comes back with the write). */
function invalidateOtherProfiles(queryClient: QueryClient, id: string) {
  void queryClient.invalidateQueries({
    queryKey: qk.personAll,
    predicate: (q) => q.queryKey[1] !== id,
  });
}

// --- Contact log -----------------------------------------------------------------

/** A new or edited log entry: how, when, a summary and what was said. */
export type LogDraft = {
  text: string;
  kind?: LogKind;
  date?: string;
  details?: string | null;
};

const newestLogFirst = (a: ContactLog, b: ContactLog) =>
  b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at);

export function useAddLog(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: (draft: LogDraft) => {
      const logId = newId();
      const meta = queryClient.getQueryData<Meta>(qk.meta);
      const today = meta?.today ?? "";
      // Online the server dates it. Offline it is sent later, so it needs the
      // day it was written: the one case that asks the device clock, because the
      // server's last "today" may be days old by then. Never before that day.
      const offlineDay = () => {
        if (!meta || onlineManager.isOnline()) return undefined;
        const device = localDate(new Date().toISOString(), meta.timezone);
        return device > today ? device : today;
      };
      const body = { ...draft, date: draft.date ?? offlineDay() };
      return unwrap(
        api.POST("/api/people/{person_id}/logs", {
          params: { path: { person_id: id } },
          body: { ...body, id: logId },
        }),
        () => localLog(logId, id, { ...body, date: body.date ?? today }),
      );
    },
    onSuccess: (log) => {
      queryClient.setQueryData<Person>(qk.person(id), (p) =>
        p
          ? {
              ...p,
              contact_logs: [log, ...p.contact_logs].sort(newestLogFirst),
            }
          : p,
      );
      settle(queryClient, id);
    },
    onError: () => settle(queryClient, id),
  });
}

export function useUpdateLog(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: ({
      log,
      patch,
    }: {
      log: ContactLog;
      patch: Partial<LogDraft>;
    }) =>
      unwrap(
        api.PATCH("/api/contact-logs/{log_id}", {
          params: { path: { log_id: log.id } },
          body: patch,
        }),
      ),
    onMutate: async ({ log, patch }): Promise<Rollback> => ({
      rollback: await patchPerson(queryClient, id, (p) => ({
        ...p,
        contact_logs: p.contact_logs
          .map((l) => (l.id === log.id ? { ...l, ...patch } : l))
          .sort(newestLogFirst),
      })),
    }),
    onError: (_e, _v, ctx) => {
      ctx?.rollback?.();
      settle(queryClient, id);
    },
    onSuccess: () => settle(queryClient, id),
  });
}

/** Delete a log entry with Undo (decision 27): sent after the Undo window. */
export function useDeleteLog(id: string) {
  const queryClient = useQueryClient();
  const key = qk.person(id);
  const put = (log: ContactLog, present: boolean) =>
    queryClient.setQueryData<Person>(key, (p) =>
      p
        ? {
            ...p,
            contact_logs: present
              ? [...p.contact_logs.filter((l) => l.id !== log.id), log].sort(
                  newestLogFirst,
                )
              : p.contact_logs.filter((l) => l.id !== log.id),
          }
        : p,
    );
  return (log: ContactLog, onSent?: () => void) => {
    const job = `log:${log.id}`;
    hiddenLogs.add(log.id);
    void queryClient.cancelQueries({ queryKey: key });
    put(log, false);
    deferredDeletes.schedule(job, () => {
      onSent?.();
      unwrap(
        api.DELETE("/api/contact-logs/{log_id}", {
          params: { path: { log_id: log.id } },
          keepalive: true,
        }),
      )
        .catch((e: Error) => {
          // Already gone (e.g. the person was deleted meanwhile): that's done.
          if (e instanceof ApiError && e.status === 404) return;
          hiddenLogs.delete(log.id);
          put(log, true);
          toast.error(`Couldn’t delete the note: ${e.message}`);
        })
        .finally(() => {
          hiddenLogs.delete(log.id);
          // "Last contact" may change with it.
          void queryClient.invalidateQueries({ queryKey: key });
          void queryClient.invalidateQueries({ queryKey: qk.peopleAll });
        });
    });
    return () => {
      if (!deferredDeletes.cancel(job)) return false;
      hiddenLogs.delete(log.id);
      put(log, true);
      return true;
    };
  };
}

// --- Notes (decision 35) ------------------------------------------------------------

/** Pinned first, then newest (the server's order). */
const notesOrder = (a: PersonNote, b: PersonNote) =>
  Number(b.pinned) - Number(a.pinned) ||
  b.created_at.localeCompare(a.created_at);

export function useAddNote(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: (body: { text: string; pinned?: boolean }) => {
      const noteId = newId();
      return unwrap(
        api.POST("/api/people/{person_id}/notes", {
          params: { path: { person_id: id } },
          body: { ...body, id: noteId },
        }),
        () => localNote(noteId, id, body),
      );
    },
    onSuccess: (note) => {
      queryClient.setQueryData<Person>(qk.person(id), (p) =>
        p ? { ...p, notes: [note, ...p.notes].sort(notesOrder) } : p,
      );
      settle(queryClient, id);
    },
    onError: () => settle(queryClient, id),
  });
}

/** Edit or pin a note: shows at once, rolls back if the server refuses. */
export function useUpdateNote(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: ({
      note,
      patch,
    }: {
      note: PersonNote;
      patch: { text?: string; pinned?: boolean };
    }) =>
      unwrap(
        api.PATCH("/api/person-notes/{note_id}", {
          params: { path: { note_id: note.id } },
          body: patch,
        }),
        () => ({ ...note, ...patch }),
      ),
    onMutate: async ({ note, patch }): Promise<Rollback> => ({
      rollback: await patchPerson(queryClient, id, (p) => ({
        ...p,
        notes: p.notes
          .map((n) => (n.id === note.id ? { ...n, ...patch } : n))
          .sort(notesOrder),
      })),
    }),
    onError: (_e, _v, ctx) => {
      ctx?.rollback?.();
      settle(queryClient, id);
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Person>(qk.person(id), (p) =>
        p
          ? {
              ...p,
              notes: p.notes
                .map((n) => (n.id === saved.id ? saved : n))
                .sort(notesOrder),
            }
          : p,
      );
      settle(queryClient, id);
    },
  });
}

/** Delete a note with Undo (decision 27): sent after the Undo window. */
export function useDeleteNote(id: string) {
  const queryClient = useQueryClient();
  const key = qk.person(id);
  const put = (note: PersonNote, present: boolean) =>
    queryClient.setQueryData<Person>(key, (p) =>
      p
        ? {
            ...p,
            notes: present
              ? [...p.notes.filter((n) => n.id !== note.id), note].sort(
                  notesOrder,
                )
              : p.notes.filter((n) => n.id !== note.id),
          }
        : p,
    );
  return (note: PersonNote, onSent?: () => void) => {
    const job = `note:${note.id}`;
    hiddenNotes.add(note.id);
    void queryClient.cancelQueries({ queryKey: key });
    put(note, false);
    deferredDeletes.schedule(job, () => {
      onSent?.();
      unwrap(
        api.DELETE("/api/person-notes/{note_id}", {
          params: { path: { note_id: note.id } },
          keepalive: true,
        }),
      )
        .catch((e: Error) => {
          if (e instanceof ApiError && e.status === 404) return;
          hiddenNotes.delete(note.id);
          put(note, true);
          toast.error(`Couldn’t delete the note: ${e.message}`);
        })
        .finally(() => {
          // Drop it from the raw cache first: a refetch that landed during
          // the Undo window may still hold it, and it must not flash back.
          put(note, false);
          hiddenNotes.delete(note.id);
          void queryClient.invalidateQueries({ queryKey: key });
        });
    });
    return () => {
      if (!deferredDeletes.cancel(job)) return false;
      hiddenNotes.delete(note.id);
      put(note, true);
      return true;
    };
  };
}

// --- Photo and delete ------------------------------------------------------------

export function useUploadPhoto(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return unwrap(
        api.PUT("/api/people/{person_id}/photo", {
          params: { path: { person_id: id } },
          // FormData goes through as is: the browser sets the multipart header.
          body: form as unknown as { file: string },
        }),
      );
    },
    onSuccess: (person) => settle(queryClient, id, person),
    onError: () => settle(queryClient, id),
  });
}

export function useDeletePhoto(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationKey: writeKey(id),
    mutationFn: () =>
      unwrap(
        api.DELETE("/api/people/{person_id}/photo", {
          params: { path: { person_id: id } },
        }),
      ),
    onMutate: async (): Promise<Rollback> => ({
      rollback: await patchPerson(queryClient, id, (p) => ({
        ...p,
        photo_url: null,
      })),
    }),
    onError: (_e, _v, ctx) => {
      ctx?.rollback?.();
      settle(queryClient, id);
    },
    onSuccess: () => settle(queryClient, id),
  });
}

/**
 * Delete forever (after the confirm dialog). Their tasks and events stay and
 * only lose the link; a task waiting on them keeps the name as text (server).
 */
export function useDeletePerson(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    // After any edit still in flight, so that one doesn't come back 404.
    scope: scopeOf(id),
    mutationFn: () =>
      unwrap(
        api.DELETE("/api/people/{person_id}", {
          params: { path: { person_id: id } },
        }),
      ),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: qk.person(id) });
      forgetRecent("person", id);
    },
    onSettled: () => {
      invalidatePeople(queryClient);
      invalidateTaskViews(queryClient);
      void queryClient.invalidateQueries({ queryKey: qk.eventsAll });
      // Their family entries elsewhere lose the link (and the back-link goes).
      void queryClient.invalidateQueries({ queryKey: qk.personAll });
    },
  });
}

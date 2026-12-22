// A person, note or log added offline (decision 41): shown until the sync
// brings the server's own version.
import type { QueryClient } from "@tanstack/react-query";

import type { ContactLog, Person, PersonCard, PersonNote } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

type S = components["schemas"];

const now = () => new Date().toISOString();

export const localNote = (
  id: string,
  personId: string,
  body: S["NoteCreate"],
): PersonNote => ({
  id,
  person_id: personId,
  text: body.text,
  pinned: body.pinned ?? false,
  created_at: now(),
  updated_at: now(),
});

export const localLog = (
  id: string,
  personId: string,
  body: S["ContactLogCreate"] & { date: string },
): ContactLog => ({
  id,
  person_id: personId,
  date: body.date,
  kind: body.kind ?? "other",
  text: body.text,
  details: body.details ?? null,
  created_at: now(),
});

/** The birthday (its next date and age) comes with the sync. */
export function localPerson(id: string, body: S["PersonCreate"]): Person {
  return {
    id,
    full_name: body.full_name,
    nickname: body.nickname ?? null,
    photo_url: null,
    birthday: null,
    main_instagram: null,
    work: null,
    notes: body.notes ? [localNote(id, id, { text: body.notes })] : [],
    contacts: (body.contacts ?? []).map((c) => ({
      kind: c.kind,
      label: c.label ?? null,
      value: c.value,
      value_e164: null,
      is_main: c.is_main ?? false,
    })),
    family: body.family ?? [],
    linked_from: [],
    jobs: body.jobs ?? [],
    tags: body.tags ?? [],
    custom_fields: body.custom_fields ?? [],
    space_ids: body.space_ids ?? [],
    contact_logs: [],
    last_contacted: null,
    tasks: [],
    events: [],
    created_at: now(),
    updated_at: now(),
  };
}

/** Their page, and the lists that would hold them (searches are left alone). */
export function showNewPerson(queryClient: QueryClient, person: Person) {
  queryClient.setQueryData(qk.person(person.id), person);
  const main = (kind: "email" | "phone") =>
    person.contacts.find((c) => c.kind === kind && c.is_main)?.value ?? null;
  const phone = main("phone");
  const card: PersonCard = {
    id: person.id,
    full_name: person.full_name,
    nickname: person.nickname,
    photo_url: null,
    birthday: null,
    main_email: main("email"),
    main_phone: phone ? { value: phone, e164: null } : null,
    main_instagram: null,
    work: null,
    space_ids: person.space_ids,
    tags: person.tags,
    last_contacted: null,
  };
  for (const [key, list] of queryClient.getQueriesData<PersonCard[]>({
    queryKey: qk.peopleAll,
  })) {
    const f = (key[1] ?? {}) as {
      q?: string;
      tag?: string;
      personal?: boolean;
      space_id?: string;
      sort?: string;
    };
    if (!list || f.q || f.tag) continue;
    if (f.space_id && !person.space_ids.includes(f.space_id)) continue;
    if (f.personal && person.space_ids.length > 0) continue;
    const next = [...list, card];
    if (!f.sort || f.sort === "name")
      next.sort((a, b) => a.full_name.localeCompare(b.full_name));
    queryClient.setQueryData(key, next);
  }
}

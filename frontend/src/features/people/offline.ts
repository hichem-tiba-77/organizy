// A person, note or log added offline (decision 41): shown until the sync
// brings the server's own version.
import type { QueryClient } from "@tanstack/react-query";

import type {
  ContactLog,
  Meta,
  Person,
  PersonCard,
  PersonNote,
} from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { qk } from "@/lib/query";

import { storedContact } from "./logic";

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

/**
 * A birthday as typed, with its next date and age counted from the server's
 * last "today" (Feb 29 falls on Feb 28, like services/birthdays.py).
 */
export function localBirthday(
  b: S["BirthdayIn"] | null | undefined,
  today: string | undefined,
): Person["birthday"] {
  if (!b || !today) return null;
  const inYear = (year: number) => {
    const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
    const day = b.month === 2 && b.day === 29 && !leap ? 28 : b.day;
    const two = (n: number) => String(n).padStart(2, "0");
    return `${year}-${two(b.month)}-${two(day)}`;
  };
  const thisYear = Number(today.slice(0, 4));
  const next =
    inYear(thisYear) >= today ? inYear(thisYear) : inYear(thisYear + 1);
  const year = b.year ?? null;
  return {
    day: b.day,
    month: b.month,
    year,
    next,
    age_next: year === null ? null : Number(next.slice(0, 4)) - year,
  };
}

const workOf = (jobs: Person["jobs"]): Person["work"] => {
  const job = jobs.find((j) => j.is_current);
  return job ? { company: job.company, role: job.role ?? null } : null;
};

/** The main contact of a kind, as cards show it. */
const mainOf = (contacts: Person["contacts"], kind: string) =>
  contacts.find((c) => c.kind === kind && c.is_main);

export function localPerson(
  id: string,
  body: S["PersonCreate"],
  today?: string,
): Person {
  return {
    id,
    full_name: body.full_name,
    nickname: body.nickname ?? null,
    photo_url: null,
    birthday: localBirthday(body.birthday, today),
    main_instagram: null,
    work: workOf(body.jobs ?? []),
    notes: body.notes ? [localNote(id, id, { text: body.notes })] : [],
    contacts: (body.contacts ?? []).map((c) => ({
      kind: c.kind,
      label: c.label ?? null,
      value: storedContact(c.kind, c.value) ?? c.value,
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

function cardOf(person: Person): PersonCard {
  const phone = mainOf(person.contacts, "phone");
  return {
    id: person.id,
    full_name: person.full_name,
    nickname: person.nickname,
    photo_url: person.photo_url,
    birthday: person.birthday,
    main_email: mainOf(person.contacts, "email")?.value ?? null,
    main_phone: phone ? { value: phone.value, e164: phone.value_e164 } : null,
    main_instagram: person.main_instagram,
    work: person.work,
    space_ids: person.space_ids,
    tags: person.tags,
    last_contacted: person.last_contacted,
  };
}

/** Their card in every list that holds them now (searches only update it). */
function showCard(queryClient: QueryClient, person: Person) {
  const card = cardOf(person);
  for (const [key, list] of queryClient.getQueriesData<PersonCard[]>({
    queryKey: qk.peopleAll,
  })) {
    if (!list) continue;
    const f = (key[1] ?? {}) as {
      q?: string;
      tag?: string;
      personal?: boolean;
      space_id?: string;
      sort?: string;
    };
    const listed = list.some((p) => p.id === card.id);
    const belongs =
      f.q || f.tag
        ? listed
        : (!f.space_id || card.space_ids.includes(f.space_id)) &&
          (!f.personal || card.space_ids.length === 0);
    if (!belongs) {
      if (listed)
        queryClient.setQueryData(
          key,
          list.filter((p) => p.id !== card.id),
        );
      continue;
    }
    const next = listed
      ? list.map((p) => (p.id === card.id ? card : p))
      : [...list, card];
    if (!f.sort || f.sort === "name")
      next.sort((a, b) => a.full_name.localeCompare(b.full_name));
    queryClient.setQueryData(key, next);
  }
}

/** Their page, and the lists that would hold them (searches are left alone). */
export function showNewPerson(queryClient: QueryClient, person: Person) {
  queryClient.setQueryData(qk.person(person.id), person);
  showCard(queryClient, person);
}

/**
 * An edited profile. The page already shows what was typed (the optimistic
 * write); this fills in what the server works out from it, and the cards.
 */
export function showPersonEdit(
  queryClient: QueryClient,
  id: string,
  change: { birthday?: S["BirthdayIn"] | null } = {},
): Person | undefined {
  const person = queryClient.getQueryData<Person>(qk.person(id));
  if (!person) return undefined;
  const today = queryClient.getQueryData<Meta>(qk.meta)?.today;
  const next: Person = {
    ...person,
    birthday:
      "birthday" in change
        ? localBirthday(change.birthday, today)
        : person.birthday,
    work: workOf(person.jobs),
    main_instagram: mainOf(person.contacts, "instagram")?.value ?? null,
  };
  queryClient.setQueryData(qk.person(id), next);
  showCard(queryClient, next);
  return next;
}

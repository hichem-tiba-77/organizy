// Pure helpers for the People pages. Birthdays, ages and "next birthday" come
// from the server; these only turn them into labels and links.
import type { PersonCard, TagKind } from "@/lib/api";
import { daysBetween, parseISODate } from "@/lib/dates";

export type PeopleSort = "name" | "birthday" | "last_contacted";

export type PeopleFilter = {
  q?: string;
  space_id?: string;
  personal?: boolean;
  tag?: string;
  tag_kind?: TagKind;
  sort: PeopleSort;
};

const SORTS: PeopleSort[] = ["name", "birthday", "last_contacted"];
const KINDS: TagKind[] = ["hobby", "like", "dislike"];

/** ?q= &space=<id>|personal &tag= &kind= &sort= → the list's API filter. */
export function peopleFilterFromParams(params: URLSearchParams): PeopleFilter {
  const filter: PeopleFilter = { sort: "name" };
  const q = params.get("q")?.trim();
  if (q) filter.q = q;
  const space = params.get("space");
  if (space === "personal") filter.personal = true;
  else if (space) filter.space_id = space;
  const tag = params.get("tag")?.trim();
  if (tag) {
    filter.tag = tag;
    const kind = params.get("kind") as TagKind | null;
    if (kind && KINDS.includes(kind)) filter.tag_kind = kind;
  }
  const sort = params.get("sort") as PeopleSort | null;
  if (sort && SORTS.includes(sort)) filter.sort = sort;
  return filter;
}

/** tel: link: the normalized number when there is one, else the digits typed. */
export const telHref = (value: string, e164: string | null) =>
  `tel:${e164 ?? value.replace(/[^\d+]/g, "")}`;

/** Call / WhatsApp / email links for the main contacts. */
export function contactLinks(
  person: Pick<PersonCard, "main_phone" | "main_email">,
): { call: string | null; whatsapp: string | null; email: string | null } {
  const phone = person.main_phone;
  return {
    call: phone ? telHref(phone.value, phone.e164) : null,
    // wa.me needs the international number, digits only.
    whatsapp: phone?.e164
      ? `https://wa.me/${phone.e164.replace(/\D/g, "")}`
      : null,
    email: person.main_email ? `mailto:${person.main_email}` : null,
  };
}

const dayMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "Birthday in 5 days · turns 30" from the server's next occurrence. */
export function birthdayLabel(
  birthday: { next: string; age_next: number | null },
  today: string,
): string {
  const days = daysBetween(today, birthday.next);
  const when =
    days === 0
      ? "today"
      : days === 1
        ? "tomorrow"
        : days < 7
          ? `in ${days} days`
          : dayMonth.format(parseISODate(birthday.next));
  return `Birthday ${when}${birthday.age_next !== null ? ` · turns ${birthday.age_next}` : ""}`;
}

export type ContactDraft = {
  kind: "email" | "phone";
  label: string | null;
  value: string;
  is_main: boolean;
};

/** Star contact `index` as the main one of its kind (the others of that kind lose it). */
export function setMain(
  contacts: ContactDraft[],
  index: number,
): ContactDraft[] {
  const kind = contacts[index]?.kind;
  return contacts.map((c, i) =>
    c.kind === kind ? { ...c, is_main: i === index } : c,
  );
}

export const RELATIONS = [
  "father",
  "mother",
  "brother",
  "sister",
  "spouse",
  "child",
  "other",
] as const;
export type Relation = (typeof RELATIONS)[number];

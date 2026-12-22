// Pure helpers for the People pages. Birthdays, ages and "next birthday" come
// from the server; these only turn them into labels and links.
import type { components } from "@/lib/api/schema";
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

/** Call / WhatsApp / email / Instagram links for the main contacts. */
export function contactLinks(
  person: Pick<PersonCard, "main_phone" | "main_email"> &
    Partial<Pick<PersonCard, "main_instagram">>,
): {
  call: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
} {
  const phone = person.main_phone;
  return {
    instagram: person.main_instagram
      ? profileHref("instagram", person.main_instagram)
      : null,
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
  const date = dayMonth.format(parseISODate(birthday.next));
  // Relative words for the coming week, with the date so it can be planned for.
  const when =
    days === 0
      ? "today"
      : days === 1
        ? `tomorrow, ${date}`
        : days < 7
          ? `in ${days} days, ${date}`
          : date;
  return `Birthday ${when}${birthday.age_next !== null ? ` · turns ${birthday.age_next}` : ""}`;
}

export type ContactKind = components["schemas"]["ContactIn"]["kind"];

/**
 * The link for a stored contact. Social profiles are stored as the bare handle
 * (the server cleans up "@name" and pasted links), a website as its full URL.
 */
export function profileHref(
  kind: ContactKind,
  value: string,
  e164: string | null = null,
): string {
  switch (kind) {
    case "email":
      return `mailto:${value}`;
    case "phone":
      return telHref(value, e164);
    case "instagram":
      return `https://instagram.com/${value}`;
    case "linkedin":
      return `https://www.linkedin.com/in/${value}`;
    case "facebook":
      return `https://facebook.com/${value}`;
    case "tiktok":
      return `https://www.tiktok.com/@${value}`;
    case "telegram":
      return `https://t.me/${value}`;
    case "website":
      return value;
  }
}

/** How a contact reads on screen: "@handle" where the network writes it so. */
export function profileText(kind: ContactKind, value: string): string {
  if (kind === "instagram" || kind === "tiktok" || kind === "telegram")
    return `@${value}`;
  if (kind === "facebook" && value.startsWith("profile.php"))
    return "Facebook profile";
  if (kind === "website")
    return value
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/$/, "");
  return value;
}

export type ContactDraft = {
  kind: ContactKind;
  label: string | null;
  value: string;
  is_main: boolean;
};

type Social = Exclude<ContactKind, "email" | "phone" | "website">;
/** Same rules as the server's (services/profiles.py): keep them in step. */
const NETWORKS: Record<
  Social,
  { name: string; host: string; prefix: string; notProfiles: string[] }
> = {
  instagram: {
    name: "Instagram",
    host: "instagram.com",
    prefix: "",
    notProfiles: ["p", "reel", "reels", "stories", "explore", "tv"],
  },
  linkedin: {
    name: "LinkedIn",
    host: "linkedin.com",
    prefix: "in/",
    notProfiles: [],
  },
  facebook: {
    name: "Facebook",
    host: "facebook.com",
    prefix: "",
    notProfiles: ["groups", "events", "pages", "watch", "photo", "share"],
  },
  tiktok: {
    name: "TikTok",
    host: "tiktok.com",
    prefix: "@",
    notProfiles: ["video", "tag", "music"],
  },
  telegram: { name: "Telegram", host: "t.me", prefix: "", notProfiles: [] },
};
const SCHEME = /^https?:\/\//i;

/** The handle inside a pasted profile link, the value if it is no link, or null. */
function handleFromLink(kind: Social, value: string): string | null {
  const { host, prefix, notProfiles } = NETWORKS[kind];
  let url: URL;
  try {
    url = new URL(SCHEME.test(value) ? value : `https://${value}`);
  } catch {
    return value;
  }
  // A login or a port in it: not a link to a profile.
  if (url.username || /:\d/.test(value)) return value;
  if (url.host.replace(/^www\./, "").replace(/^m\./, "") !== host) return value;
  let path = url.pathname.replace(/^\/+|\/+$/g, "");
  if (kind === "facebook" && path === "profile.php") {
    const id = url.searchParams.get("id");
    return id ? `profile.php?id=${id}` : null;
  }
  if (prefix) {
    if (!path.startsWith(prefix)) return null; // e.g. a company page
    path = path.slice(prefix.length);
  }
  const first = path.split("/")[0];
  return notProfiles.includes(first.toLowerCase()) ? null : first;
}

/** The value the server will store for this contact, or null if it refuses it. */
export function storedContact(kind: ContactKind, typed: string): string | null {
  const value = typed.trim();
  if (!value || value.length > 200) return null;
  if (kind === "phone") return value;
  if (kind === "email") {
    const [local, domain = "", ...more] = value.split("@");
    const odd = /[\s,;:()<>[\]\\"/]/; // never in an address
    const ok =
      more.length === 0 &&
      !/[\s,;:()<>[\]\\"]/.test(local) &&
      local.split(".").every(Boolean) &&
      !odd.test(domain) &&
      domain.includes(".") &&
      domain.split(".").every((part) => /^[^-_]([^_]*[^-_])?$/.test(part)) &&
      !/\.(local|localhost|invalid|test|onion|arpa)$/i.test(domain);
    return ok ? value : null;
  }
  if (kind === "website") {
    if (!/^[^\s/]+\.[^\s/]{2,}(\/\S*)?$/.test(value.replace(SCHEME, "")))
      return null;
    return SCHEME.test(value) ? value : `https://${value}`;
  }
  const handle = handleFromLink(kind, value)
    ?.trim()
    .replace(/^@/, "")
    .replace(/\/+$/, "");
  if (!handle) return null;
  if (kind === "facebook" && /^profile\.php\?id=\d{1,30}$/.test(handle))
    return handle;
  return /^[A-Za-z0-9._-]{1,100}$/.test(handle) ? handle : null;
}

/**
 * What the server would refuse, said while the form is still open: a change
 * made offline is only checked at the sync, when the form is long gone.
 */
export function contactProblem(
  contacts: Pick<ContactDraft, "kind" | "value">[],
): string | null {
  for (const { kind, value } of contacts) {
    if (storedContact(kind, value) !== null) continue;
    const v = value.trim().slice(0, 60);
    if (value.trim().length > 200) return `“${v}…” is too long`;
    if (kind === "email") return `“${v}” is not an email address`;
    if (kind === "website") return `“${v}” is not a website address`;
    const network = kind === "phone" ? "" : NETWORKS[kind].name;
    return `“${v}” is not a profile on ${network}`;
  }
  return null;
}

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

export type Relation = components["schemas"]["FamilyEntry"]["relation"];

/** Relations as the pickers group them (decision 32). */
export const RELATION_GROUPS: { label: string; relations: Relation[] }[] = [
  {
    label: "Close family",
    relations: [
      "father",
      "mother",
      "brother",
      "sister",
      "spouse",
      "fiance",
      "child",
    ],
  },
  {
    label: "Extended family",
    relations: [
      "grandfather",
      "grandmother",
      "uncle",
      "aunt",
      "cousin",
      "nephew",
      "niece",
      "in_law",
    ],
  },
  { label: "Friends", relations: ["friend", "best_friend"] },
  { label: "Other", relations: ["other"] },
];
export const RELATIONS: Relation[] = RELATION_GROUPS.flatMap(
  (g) => g.relations,
);

const RELATION_LABELS: Partial<Record<Relation, string>> = {
  best_friend: "Best friend",
  in_law: "In-law",
  fiance: "Fiancé(e)",
};
export const relationLabel = (r: Relation) =>
  RELATION_LABELS[r] ?? r.charAt(0).toUpperCase() + r.slice(1);

/**
 * The person in the book whose full name is exactly `name` (ignoring case and
 * spaces), so a family or friend entry can link to their profile. Never `self`.
 */
export function matchPerson(
  name: string,
  people: { id: string; full_name: string }[],
  self: string,
): string | null {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return null;
  const found = people.filter(
    (p) => p.id !== self && p.full_name.trim().toLowerCase() === wanted,
  );
  // Two people with the same name: don't guess, let them pick one.
  return found.length === 1 ? found[0].id : null;
}

// --- Work (decision 34) ------------------------------------------------------------

type Years = {
  start_year?: number | null;
  end_year?: number | null;
  is_current?: boolean;
};

/** "2021 – 2024", "2023 – now", "Until 2020"… ("" when nothing is known). */
export function jobYears({ start_year, end_year, is_current }: Years): string {
  const end = is_current ? "now" : end_year;
  if (start_year && end)
    return start_year === end ? `${start_year}` : `${start_year} – ${end}`;
  if (start_year) return `From ${start_year}`;
  if (is_current) return "Now";
  if (end_year) return `Until ${end_year}`;
  return "";
}

const CONTACT_KIND_ORDER = ["phone", "email"];

/**
 * Contacts for display: phones, then emails, then profiles, the main one
 * first in its kind; otherwise in the order they were added (a new phone no
 * longer lands under the email, user test polish).
 */
export function contactsInOrder<T extends { kind: string; is_main: boolean }>(
  contacts: T[],
): T[] {
  // Other kinds keep the place where their first entry was added.
  const rank = (k: string) => {
    const i = CONTACT_KIND_ORDER.indexOf(k);
    if (i !== -1) return i;
    return CONTACT_KIND_ORDER.length + contacts.findIndex((c) => c.kind === k);
  };
  return contacts
    .map((contact, index) => ({ contact, index }))
    .sort(
      (a, b) =>
        rank(a.contact.kind) - rank(b.contact.kind) ||
        Number(b.contact.is_main) - Number(a.contact.is_main) ||
        a.index - b.index,
    )
    .map((x) => x.contact);
}

/** "Engineer at Example Labs", or just the company. */
export const workLine = (w: { company: string; role?: string | null }) =>
  w.role ? `${w.role} at ${w.company}` : w.company;

/**
 * A phone typed without "+" or "00": the server reads it as a local number
 * (meta.phone_prefix), so WhatsApp gets that country code.
 */
export function missingCountryCode(value: string): boolean {
  const v = value.trim();
  return /\d/.test(v) && !/^(\+|00)/.test(v);
}

/**
 * A card's tags with the one being filtered on first, so it never hides behind
 * "+1" (user test 5). Same match as the server: kind if given, any case.
 */
export function tagsForCard(
  tags: PersonCard["tags"],
  filter: Pick<PeopleFilter, "tag" | "tag_kind">,
): PersonCard["tags"] {
  const tag = filter.tag?.toLowerCase();
  if (!tag) return tags;
  const hit = (t: PersonCard["tags"][number]) =>
    t.value.toLowerCase() === tag &&
    (!filter.tag_kind || t.kind === filter.tag_kind);
  return [...tags.filter(hit), ...tags.filter((t) => !hit(t))];
}

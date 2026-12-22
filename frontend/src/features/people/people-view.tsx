"use client";

import {
  Briefcase,
  Cake,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/avatar";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { Page, PageHeader } from "@/components/shell/page-header";
import { SpaceDot } from "@/components/space";
import { TagChip } from "@/components/tag-chip";
import { EmptyState, SkeletonCard } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToday } from "@/features/meta/api";
import { useSpaceMap, useSpaces } from "@/features/spaces/api";
import { useHydrated } from "@/hooks/use-hydrated";
import { useSamePage } from "@/lib/same-page";
import type { PersonCard } from "@/lib/api";
import { daysBetween, formatAgo } from "@/lib/dates";
import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";
import { InstagramIcon } from "@/components/brand-icons";

import { useCreatePerson, usePeople, useTagSuggestions } from "./api";
import { fieldLabel, Select } from "./editor-parts";
import {
  BirthdayFields,
  birthdayFromDraft,
  SpacesToggle,
  TAG_KINDS,
  type BirthdayDraft,
} from "./editors";
import {
  birthdayLabel,
  contactLinks,
  type PeopleFilter,
  peopleFilterFromParams,
  type PeopleSort,
  tagsForCard,
  workLine,
} from "./logic";

/** Write filters to the URL (replace: no Back entry per keystroke). */
function useSetParams() {
  const samePage = useSamePage();
  const pathname = usePathname();
  const params = useSearchParams();
  return useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      const q = next.toString();
      samePage.replace(q ? `${pathname}?${q}` : pathname);
    },
    [samePage, pathname, params],
  );
}

// --- Toolbar ---

/** Filter by a hobby, like or dislike that someone in the book has. */
function TagFilter({ filter }: { filter: PeopleFilter }) {
  const setParams = useSetParams();
  const suggestions = useTagSuggestions(undefined).data ?? [];
  const value = filter.tag ? `${filter.tag_kind ?? ""}:${filter.tag}` : "";
  const known = suggestions.some((t) => `${t.kind}:${t.value}` === value);
  const kindTitle = TAG_KINDS.find((k) => k.kind === filter.tag_kind)?.title;
  return (
    <Select
      aria-label="Filter by tag"
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        if (!v) return setParams({ tag: null, kind: null });
        const at = v.indexOf(":");
        setParams({ kind: v.slice(0, at) || null, tag: v.slice(at + 1) });
      }}
      className={cn(
        // lg: the height of the bordered Sort group beside it.
        "h-12 max-w-48 shrink-0 rounded-full border-subtle px-3 text-meta font-medium lg:h-[34px]",
        value
          ? "border-transparent bg-primary-soft text-primary-soft-fg"
          : "text-muted-text",
      )}
    >
      <option value="">Any tag</option>
      {value && !known && (
        // A tag from the link that nobody has any more: still name its kind.
        <option value={value}>
          {kindTitle ? `${kindTitle}: ` : ""}
          {filter.tag}
        </option>
      )}
      {TAG_KINDS.map((k) => {
        const tags = suggestions.filter((t) => t.kind === k.kind);
        return (
          tags.length > 0 && (
            <optgroup key={k.kind} label={k.title}>
              {tags.map((t) => {
                const v = `${t.kind}:${t.value}`;
                // Picked, the closed select shows only this text: say which
                // kind it is ("Olives" can be a like and a dislike).
                return (
                  <option key={t.value} value={v}>
                    {/* The closed select is narrow: kind + name, no count. */}
                    {v === value
                      ? `${k.title}: ${t.value}`
                      : `${t.value} (${t.count})`}
                  </option>
                );
              })}
            </optgroup>
          )
        );
      })}
    </Select>
  );
}

function SearchBox({ value }: { value: string }) {
  const setParams = useSetParams();
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value); // last URL value handled
  const [sent, setSent] = useState(value); // last value this box wrote
  // Back/forward or "Clear filters" changes the URL: follow it. Our own write
  // coming back must not touch the box (it may already hold more typing).
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setSent(value);
      setText(value);
    }
  }
  useEffect(() => {
    const q = text.trim();
    if (q === value) return;
    const t = setTimeout(() => {
      setSent(q);
      setParams({ q: q || null });
    }, 250);
    return () => clearTimeout(t);
  }, [text, value, setParams]);
  return (
    <label className="relative mb-3 block">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-text"
        aria-hidden
      />
      <Input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search names, companies, roles"
        aria-label="Search people"
        enterKeyHint="search"
        className="pl-9 text-text"
      />
    </label>
  );
}

const SORTS: { value: PeopleSort; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "birthday", label: "Birthday" },
  { value: "last_contacted", label: "Last contact" },
];

function Toolbar({ filter }: { filter: PeopleFilter }) {
  const setParams = useSetParams();
  const fetched = useSpaces(false).data;
  const hydrated = useHydrated();
  const spaces = (hydrated && fetched) || [];
  const chip = (
    key: string,
    label: React.ReactNode,
    pressed: boolean,
    space: string | null,
  ) => (
    <button
      key={key}
      type="button"
      aria-pressed={pressed}
      onClick={() => setParams({ space })}
      className={cn(
        "flex h-12 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
        pressed
          ? "border-transparent bg-primary-soft text-primary-soft-fg"
          : "border-subtle bg-surface text-muted-text hover:text-text",
      )}
    >
      {label}
    </button>
  );
  return (
    <div className="mb-5 flex flex-col gap-3">
      <div
        role="group"
        aria-label="Show"
        className="-mx-4 flex snap-x [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
      >
        {chip("all", "Everyone", !filter.space_id && !filter.personal, null)}
        {chip("personal", "Personal", !!filter.personal, "personal")}
        {spaces.map((s) =>
          chip(
            s.id,
            <>
              <SpaceDot color={s.color} /> {s.name}
            </>,
            filter.space_id === s.id,
            s.id,
          ),
        )}
      </div>
      {/* The tag filter sits with Sort, not at the end of the scrolling space
          chips, where a phone never showed it. */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Sort by"
          className="flex rounded-full border border-subtle bg-surface"
        >
          {SORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={filter.sort === s.value}
              onClick={() =>
                setParams({ sort: s.value === "name" ? null : s.value })
              }
              className={cn(
                "h-12 rounded-full px-4 text-meta font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-8",
                filter.sort === s.value
                  ? "bg-primary text-primary-fg"
                  : "text-muted-text hover:text-text",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <TagFilter filter={filter} />
      </div>
    </div>
  );
}

// --- Card ------------------------------------------------------------------------

function ContactButton({
  href,
  label,
  icon: Icon,
  className,
}: {
  href: string;
  label: string;
  icon: typeof Phone | typeof InstagramIcon;
  className?: string;
}) {
  return (
    <a
      href={href}
      aria-label={label}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className={cn(
        "grid size-12 place-items-center rounded-full text-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:size-10",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden />
    </a>
  );
}

function PersonCardView({
  person,
  today,
  filter,
}: {
  person: PersonCard;
  today: string | undefined;
  filter: PeopleFilter;
}) {
  const tags = tagsForCard(person.tags, filter);
  const spaces = useSpaceMap();
  const links = contactLinks(person);
  const name = person.nickname || person.full_name;
  // Instagram before email: it's how most of the book is reached (user test).
  const actions = (
    [
      { href: links.call, label: `Call ${name}`, icon: Phone },
      { href: links.whatsapp, label: `WhatsApp ${name}`, icon: MessageCircle },
      {
        href: links.instagram,
        label: `Instagram ${name}`,
        icon: InstagramIcon,
      },
      { href: links.email, label: `Email ${name}`, icon: Mail },
    ] as const
  ).flatMap((a) => (a.href ? [{ ...a, href: a.href }] : []));
  const soon =
    person.birthday && today ? birthdayLabel(person.birthday, today) : null;
  // Within a week: stands out (Home shows the same window).
  const near =
    !!person.birthday &&
    !!today &&
    daysBetween(today, person.birthday.next) < 7;
  return (
    <li className="flex min-w-0 flex-col rounded-card border border-subtle bg-surface shadow-card">
      <div className="flex items-center">
        <Link
          href={`/people/${person.id}`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-card p-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Avatar
            name={person.full_name}
            photoUrl={person.photo_url}
            size="lg"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{name}</span>
            {person.nickname && (
              <span className="block truncate text-meta text-muted-text">
                {person.full_name}
              </span>
            )}
            {person.work && (
              <span className="flex items-center gap-1 text-meta text-muted-text">
                <Briefcase className="size-3 shrink-0" aria-hidden />
                {/* Company first: it's what tells people apart, so when room is
                    short the role is what gets cut (user test polish). */}
                <span
                  className="min-w-0 truncate"
                  title={workLine(person.work)}
                >
                  {person.work.company}
                  {person.work.role ? ` · ${person.work.role}` : ""}
                </span>
              </span>
            )}
            <span className="mt-1 flex items-center gap-1">
              {person.space_ids.length === 0 ? (
                <span className="text-micro text-muted-text">Personal</span>
              ) : (
                person.space_ids.map((id) => (
                  <SpaceDot
                    key={id}
                    color={spaces.get(id)?.color}
                    label={spaces.get(id)?.name}
                  />
                ))
              )}
            </span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center pr-1">
          {actions.map((a, i) => (
            <ContactButton
              key={a.label}
              {...a}
              // 3 at most: phone and the 3-column desktop grid are both
              // narrow, and the name needs the room (email is on the page).
              className={cn(i >= 3 && "hidden")}
            />
          ))}
        </div>
      </div>
      {(soon || person.last_contacted || person.tags.length > 0) && (
        <div className="-mt-1 flex flex-col gap-1 px-3 pb-3 text-meta text-muted-text">
          {soon && (
            <span
              className={cn(
                "flex items-center gap-1.5 self-start",
                near &&
                  "rounded-full bg-primary-soft px-2 py-0.5 font-medium text-primary-soft-fg",
              )}
            >
              <Cake className="size-3.5 shrink-0 text-primary" aria-hidden />
              {soon}
            </span>
          )}
          {person.last_contacted && today && (
            <span>Last contact {formatAgo(person.last_contacted, today)}</span>
          )}
          {person.tags.length > 0 && (
            <ul className="mt-1 flex flex-wrap gap-1" aria-label="Tags">
              {tags.slice(0, 4).map((t) => (
                <li key={`${t.kind}-${t.value}`}>
                  <TagChip
                    kind={t.kind}
                    value={t.value}
                    className="h-6 text-micro"
                  />
                </li>
              ))}
              {person.tags.length > 4 && (
                <li className="px-1 py-0.5 text-micro">
                  +{person.tags.length - 4}
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

// --- Add person --------------------------------------------------------------------

function AddPersonForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const create = useCreatePerson();
  const [once, saving] = useSingleFlight();
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [birthday, setBirthday] = useState<BirthdayDraft>({
    day: "",
    month: "",
    year: "",
  });
  const [spaceIds, setSpaceIds] = useState<string[]>([]);
  const bday = birthdayFromDraft(birthday);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || !bday.ok) return;
        once(() =>
          create
            .mutateAsync({
              full_name: name.trim(),
              nickname: nickname.trim() || null,
              birthday: bday.value,
              contacts: [
                ...(phone.trim()
                  ? [
                      {
                        kind: "phone" as const,
                        value: phone.trim(),
                        is_main: true,
                      },
                    ]
                  : []),
                ...(email.trim()
                  ? [
                      {
                        kind: "email" as const,
                        value: email.trim(),
                        is_main: true,
                      },
                    ]
                  : []),
              ],
              space_ids: spaceIds,
            })
            .then((person) => {
              toast.success(`${person.full_name} added`);
              onDone();
              router.push(`/people/${person.id}`);
            }),
        ); // on error the toast says what's wrong; the form stays
      }}
    >
      <label className={fieldLabel}>
        Full name
        <Input
          autoFocus
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          className="text-text"
        />
      </label>
      <label className={fieldLabel}>
        Nickname (optional)
        <Input
          maxLength={60}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          autoComplete="off"
          className="text-text"
        />
      </label>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={fieldLabel}>
          Phone
          <Input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="off"
            className="text-text"
          />
        </label>
        <label className={fieldLabel}>
          Email
          <Input
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            className="text-text"
          />
        </label>
      </div>
      <BirthdayFields value={birthday} onChange={setBirthday} />
      {!bday.ok && (
        <p role="alert" className="-mt-2 text-meta text-danger-soft-fg">
          {bday.error}
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-text">
          Spaces <span className="font-normal">(none = Personal)</span>
        </span>
        <SpacesToggle value={spaceIds} onChange={setSpaceIds} />
      </div>
      <div className="sticky bottom-0 flex bg-surface pt-2 max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:border-subtle max-lg:px-4 max-lg:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button
          type="submit"
          size="lg"
          className="flex-1"
          disabled={!name.trim() || !bday.ok || saving}
        >
          Add person
        </Button>
      </div>
    </form>
  );
}

// --- Page ------------------------------------------------------------------------

function PeopleGridSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <SkeletonCard key={i} lines={2} />
      ))}
    </div>
  );
}

export function PeopleSkeleton() {
  return (
    <Page className="max-w-5xl">
      <PageHeader title="People" />
      <PeopleGridSkeleton />
    </Page>
  );
}

export function PeopleView() {
  const params = useSearchParams();
  const filter = peopleFilterFromParams(params);
  const people = usePeople(filter);
  const today = useToday();
  const setParams = useSetParams();
  const [adding, setAdding] = useState(false);
  const filtered = !!(
    filter.q ||
    filter.space_id ||
    filter.personal ||
    filter.tag
  );

  return (
    <Page className="max-w-5xl">
      <PageHeader
        title="People"
        subtitle={
          people.data
            ? `${people.data.length} ${people.data.length === 1 ? "person" : "people"}`
            : undefined
        }
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus /> Person
          </Button>
        }
      />
      <SearchBox value={filter.q ?? ""} />
      <Toolbar filter={filter} />

      {people.isPending ? (
        <PeopleGridSkeleton />
      ) : people.isError ? (
        <EmptyState
          icon={Users}
          title="People didn’t load"
          hint={people.error.message}
          action={<Button onClick={() => people.refetch()}>Try again</Button>}
        />
      ) : people.data.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={Search}
            title="No one matches"
            hint="Try another name, space or tag."
            action={
              <Button
                variant="outline"
                onClick={() =>
                  setParams({ q: null, space: null, tag: null, kind: null })
                }
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title="Your people book is empty"
            hint="Add the people you work and live with: birthdays, contacts, work, notes."
            action={
              <Button onClick={() => setAdding(true)}>
                <Plus /> Add a person
              </Button>
            }
          />
        )
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {people.data.map((p) => (
            <PersonCardView
              key={p.id}
              person={p}
              today={today}
              filter={filter}
            />
          ))}
        </ul>
      )}

      <ResponsiveDialog
        open={adding}
        onOpenChange={setAdding}
        title="New person"
      >
        {adding && <AddPersonForm onDone={() => setAdding(false)} />}
      </ResponsiveDialog>
    </Page>
  );
}

"use client";

import { ChevronDown, Link2, Plus, Star, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { Avatar } from "@/components/avatar";
import { SpaceDot } from "@/components/space";
import { TAG_META, TagChip } from "@/components/tag-chip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useMeta } from "@/features/meta/api";
import { useSpaces } from "@/features/spaces/api";
import type { FamilyEntry, JobEntry, TagEntry, TagKind } from "@/lib/api";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

import { usePeople, useTagSuggestions, type CustomField } from "./api";
import { CONTACT_META } from "./contact-kinds";
import {
  matchPerson,
  RELATION_GROUPS,
  relationLabel,
  setMain,
  type ContactDraft,
  type ContactKind,
  missingCountryCode,
} from "./logic";

export const fieldLabel =
  "flex flex-col gap-1.5 text-meta font-medium text-muted-text";

/** Native select styled like Input (48dp on phone): reliable on Android. */
export function Select({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={cn(
        "h-12 rounded-lg border border-input bg-surface px-2 text-body text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
        className,
      )}
    />
  );
}

// --- Birthday --------------------------------------------------------------------

export type BirthdayDraft = { day: string; month: string; year: string };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const birthdayDraftOf = (
  b: { day: number; month: number; year: number | null } | null | undefined,
): BirthdayDraft => ({
  day: b ? String(b.day) : "",
  month: b ? String(b.month) : "",
  year: b?.year ? String(b.year) : "",
});

/**
 * Draft → API body. Day and month together, or nothing (decision 23). Whether
 * the date is real (e.g. 31 April) is checked by the server.
 */
export function birthdayFromDraft(d: BirthdayDraft):
  | {
      ok: true;
      value: { day: number; month: number; year: number | null } | null;
    }
  | { ok: false; error: string } {
  if (!d.day && !d.month && !d.year) return { ok: true, value: null };
  if (!d.day || !d.month) return { ok: false, error: "Pick a day and a month" };
  return {
    ok: true,
    value: {
      day: Number(d.day),
      month: Number(d.month),
      year: d.year ? Number(d.year) : null,
    },
  };
}

export function BirthdayFields({
  value,
  onChange,
}: {
  value: BirthdayDraft;
  onChange: (value: BirthdayDraft) => void;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-meta font-medium text-muted-text">
        Birthday <span className="font-normal">(year optional)</span>
      </legend>
      <div className="grid grid-cols-[5rem_1fr_6rem] gap-2">
        <Input
          id={`${id}-day`}
          aria-label="Day"
          inputMode="numeric"
          placeholder="Day"
          maxLength={2}
          value={value.day}
          onChange={(e) =>
            onChange({ ...value, day: e.target.value.replace(/\D/g, "") })
          }
          className="text-text"
        />
        <Select
          aria-label="Month"
          value={value.month}
          onChange={(e) => onChange({ ...value, month: e.target.value })}
        >
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </Select>
        <Input
          aria-label="Year"
          inputMode="numeric"
          placeholder="Year"
          maxLength={4}
          value={value.year}
          onChange={(e) =>
            onChange({ ...value, year: e.target.value.replace(/\D/g, "") })
          }
          className="text-text"
        />
      </div>
    </fieldset>
  );
}

// --- Spaces ----------------------------------------------------------------------

/** Toggle any number of spaces (no space = "Personal"). */
export function SpacesToggle({
  value,
  onChange,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const spaces = useSpaces(false).data ?? [];
  return (
    <div role="group" aria-label="Spaces" className="flex flex-wrap gap-2">
      {spaces.map((s) => {
        const on = value.includes(s.id);
        return (
          <button
            key={s.id}
            type="button"
            aria-pressed={on}
            style={spaceStyle(s.color)}
            onClick={() =>
              onChange(on ? value.filter((v) => v !== s.id) : [...value, s.id])
            }
            className={cn(
              "flex h-12 items-center gap-1.5 rounded-full border px-3 text-meta font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
              on
                ? "border-space bg-space/15 text-text"
                : "border-subtle bg-surface text-muted-text hover:text-text",
            )}
          >
            <SpaceDot color={s.color} /> {s.name}
          </button>
        );
      })}
    </div>
  );
}

// --- Row lists -------------------------------------------------------------------

function RemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      onClick={onClick}
      className="shrink-0 text-muted-text"
    >
      <Trash2 />
    </Button>
  );
}

/** Everything past the three most used kinds sits in "More". */
const MORE_KINDS: ContactKind[] = [
  "linkedin",
  "facebook",
  "tiktok",
  "telegram",
  "website",
];

const rowCard = "flex flex-col gap-2 rounded-lg bg-muted p-2";

export function ContactsEditor({
  value,
  onChange,
}: {
  value: ContactDraft[];
  onChange: (value: ContactDraft[]) => void;
}) {
  const prefix = useMeta().data?.phone_prefix;
  // The country-code hint is for numbers typed now, not every saved one.
  const [typed, setTyped] = useState<Set<number>>(new Set());
  const set = (i: number, patch: Partial<ContactDraft>) => {
    if (patch.value !== undefined) setTyped((t) => new Set(t).add(i));
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  };
  const add = (kind: ContactKind) =>
    onChange([
      ...value,
      {
        kind,
        label: null,
        value: "",
        // The first of its kind is the main one.
        is_main: !value.some((c) => c.kind === kind),
      },
    ]);
  return (
    <div className="flex flex-col gap-3">
      {value.map((c, i) => {
        const meta = CONTACT_META[c.kind];
        const Icon = meta.icon;
        // "Main" only means something when there are two of a kind.
        const several = value.filter((o) => o.kind === c.kind).length > 1;
        const labelled = c.kind === "phone" || c.kind === "email";
        const star = several && (
          <Button
            type="button"
            variant="ghost"
            aria-pressed={c.is_main}
            onClick={() => onChange(setMain(value, i))}
            className={cn(
              "shrink-0 gap-1.5",
              c.is_main ? "text-primary" : "text-muted-text",
            )}
          >
            <Star className={cn(c.is_main && "fill-current")} />
            Main
          </Button>
        );
        return (
          <div key={i} className={rowCard}>
            <div className="flex items-center gap-2">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">{meta.label}</span>
                <Icon
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-text"
                  aria-hidden
                />
                <Input
                  aria-label={meta.label}
                  type={meta.type}
                  inputMode={meta.type === "text" ? undefined : meta.type}
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder={meta.placeholder}
                  value={c.value}
                  onChange={(e) => set(i, { value: e.target.value })}
                  className="bg-surface pl-9 text-text"
                />
              </label>
              {!labelled && star}
              <RemoveButton
                label={`Remove ${c.value.trim() || meta.label}`}
                onClick={() => {
                  const rest = value.filter((_, j) => j !== i);
                  setTyped(new Set()); // indexes shift
                  // Keep a main one of that kind if any is left.
                  const other = rest.findIndex((o) => o.kind === c.kind);
                  onChange(
                    c.is_main && other >= 0 ? setMain(rest, other) : rest,
                  );
                }}
              />
            </div>
            {c.kind === "phone" &&
              typed.has(i) &&
              missingCountryCode(c.value) &&
              prefix && (
                <p className="-mt-1 px-1 text-micro text-muted-text">
                  No country code: read as a {prefix} number (WhatsApp too).
                  Start with + for another country.
                </p>
              )}
            {labelled && (
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Label"
                  placeholder="Label (personal, work…)"
                  maxLength={50}
                  value={c.label ?? ""}
                  onChange={(e) => set(i, { label: e.target.value || null })}
                  className="flex-1 bg-surface text-text"
                />
                {star}
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {(["phone", "email", "instagram"] as const).map((kind) => (
          <Button
            key={kind}
            type="button"
            variant="outline"
            onClick={() => add(kind)}
          >
            <Plus /> {CONTACT_META[kind].label}
          </Button>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline">
              More <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {MORE_KINDS.map((kind) => {
              const Icon = CONTACT_META[kind].icon;
              return (
                <DropdownMenuItem
                  key={kind}
                  className="min-h-12 lg:min-h-8"
                  onSelect={() => add(kind)}
                >
                  <Icon className="size-4" aria-hidden />
                  {CONTACT_META[kind].label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

/** Relation picker, grouped (close family, extended family, friends). */
function RelationSelect({
  value,
  onChange,
}: {
  value: FamilyEntry["relation"];
  onChange: (value: FamilyEntry["relation"]) => void;
}) {
  return (
    <Select
      aria-label="Relation"
      value={value}
      onChange={(e) => onChange(e.target.value as FamilyEntry["relation"])}
      className="w-36 shrink-0"
    >
      {RELATION_GROUPS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.relations.map((r) => (
            <option key={r} value={r}>
              {relationLabel(r)}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}

/**
 * Family and friends (decision 32). Typing the full name of someone already in
 * the book links the entry to their profile (and offers their names).
 */
export function FamilyEditor({
  value,
  onChange,
  selfId,
}: {
  value: FamilyEntry[];
  onChange: (value: FamilyEntry[]) => void;
  selfId: string;
}) {
  const people = (usePeople().data ?? []).filter((p) => p.id !== selfId);
  // The row whose name field has focus: it shows people from the book to link.
  const [typing, setTyping] = useState<number | null>(null);
  const set = (i: number, patch: Partial<FamilyEntry>) =>
    onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const suggestions = (f: FamilyEntry) => {
    const q = f.name.trim().toLowerCase();
    if (!q || f.person_id) return [];
    return people
      .filter((p) => p.full_name.toLowerCase().includes(q))
      .slice(0, 4);
  };
  return (
    <div className="flex flex-col gap-3">
      {value.length === 0 && people.length > 0 && (
        <p className="text-meta text-muted-text">
          Someone in your book? Type their name to link their profile.
        </p>
      )}
      {value.map((f, i) => (
        <div key={i} className={rowCard}>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Name"
              placeholder="Name, or someone in your book"
              maxLength={120}
              autoComplete="off"
              value={f.name}
              onFocus={() => setTyping(i)}
              onBlur={() => setTyping(null)}
              onChange={(e) =>
                set(i, {
                  name: e.target.value,
                  person_id: matchPerson(e.target.value, people, selfId),
                })
              }
              className="min-w-0 flex-1 bg-surface text-text"
            />
            <RemoveButton
              label={`Remove ${f.name || "person"}`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            />
          </div>
          {typing === i && suggestions(f).length > 0 && (
            <ul
              aria-label="Link to someone in your book"
              className="flex flex-col rounded-lg bg-surface p-1 shadow-card dark:bg-surface-raised dark:ring-1 dark:ring-strong"
            >
              {suggestions(f).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    // Keep focus in the field so the list doesn't close first.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      set(i, { name: p.full_name, person_id: p.id });
                      setTyping(null);
                    }}
                    className="flex min-h-12 w-full items-center gap-2.5 rounded-md px-2 text-left text-body text-text hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-10"
                  >
                    <Avatar
                      name={p.full_name}
                      photoUrl={p.photo_url}
                      size="sm"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {p.full_name}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-meta text-primary">
                      <Link2 className="size-3.5" aria-hidden /> Link
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2">
            <RelationSelect
              value={f.relation}
              onChange={(relation) => set(i, { relation })}
            />
            <Input
              aria-label="Note"
              placeholder="Note (mother’s side…)"
              maxLength={80}
              value={f.note ?? ""}
              onChange={(e) => set(i, { note: e.target.value || null })}
              className="min-w-0 flex-1 bg-surface text-text"
            />
          </div>
          {f.person_id && (
            <div className="flex items-center gap-1.5 pl-1 text-meta text-primary">
              <Link2 className="size-3.5" aria-hidden /> Linked to their profile
              <Button
                type="button"
                variant="ghost"
                className="ml-auto text-muted-text"
                onClick={() => set(i, { person_id: null })}
              >
                Unlink
              </Button>
            </div>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() =>
          onChange([
            ...value,
            { name: "", relation: "friend", note: null, person_id: null },
          ])
        }
      >
        <Plus /> Add someone
      </Button>
    </div>
  );
}

// --- Work (decision 34) --------------------------------------------------------------

/** A job as typed: years stay text until saved. */
export type JobDraft = {
  company: string;
  role: string;
  start: string;
  end: string;
  current: boolean;
};

export const jobDraftOf = (j: JobEntry): JobDraft => ({
  company: j.company,
  role: j.role ?? "",
  start: j.start_year ? String(j.start_year) : "",
  end: j.end_year ? String(j.end_year) : "",
  current: j.is_current ?? false,
});

/** Drafts → API body, or the first problem to show. Empty rows are dropped. */
export function jobsFromDrafts(
  drafts: JobDraft[],
): { ok: true; value: JobEntry[] } | { ok: false; error: string } {
  const jobs: JobEntry[] = [];
  for (const d of drafts) {
    const company = d.company.trim();
    if (!company && !d.role.trim()) continue;
    if (!company) return { ok: false, error: "Each job needs a company" };
    const year = (v: string) => (v ? Number(v) : null);
    const start = year(d.start);
    const end = d.current ? null : year(d.end);
    for (const y of [start, end])
      if (y !== null && (y < 1900 || y > 2100))
        return { ok: false, error: "Use a year like 2024" };
    if (start && end && end < start)
      return { ok: false, error: `${company}: the end is before the start` };
    jobs.push({
      company,
      role: d.role.trim() || null,
      start_year: start,
      end_year: end,
      is_current: d.current,
    });
  }
  return { ok: true, value: jobs };
}

function YearInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      placeholder={label}
      maxLength={4}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      className="w-20 bg-surface text-text"
    />
  );
}

export function JobsEditor({
  value,
  onChange,
}: {
  value: JobDraft[];
  onChange: (value: JobDraft[]) => void;
}) {
  const set = (i: number, patch: Partial<JobDraft>) =>
    onChange(value.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <div className="flex flex-col gap-3">
      {value.map((d, i) => (
        <div key={i} className={rowCard}>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Company"
              placeholder="Company or organisation"
              maxLength={120}
              value={d.company}
              onChange={(e) => set(i, { company: e.target.value })}
              className="min-w-0 flex-1 bg-surface text-text"
            />
            <RemoveButton
              label={`Remove ${d.company || "job"}`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            />
          </div>
          <Input
            aria-label="Role"
            placeholder="Role (designer, intern…)"
            maxLength={120}
            value={d.role}
            onChange={(e) => set(i, { role: e.target.value })}
            className="bg-surface text-text"
          />
          <div className="flex flex-wrap items-center gap-2">
            <YearInput
              label="From"
              value={d.start}
              onChange={(start) => set(i, { start })}
            />
            <span className="text-muted-text" aria-hidden>
              –
            </span>
            {d.current ? (
              <span className="flex h-12 w-20 items-center px-2 text-meta text-muted-text lg:h-9">
                now
              </span>
            ) : (
              <YearInput
                label="To"
                value={d.end}
                onChange={(end) => set(i, { end })}
              />
            )}
            <label className="flex min-h-12 cursor-pointer items-center gap-2.5 px-1 text-meta font-medium text-text lg:min-h-9">
              <Checkbox
                checked={d.current}
                onCheckedChange={(on) =>
                  set(i, { current: on === true, end: "" })
                }
                className="size-5"
              />
              Works here now
            </label>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() =>
          onChange([
            ...value,
            {
              company: "",
              role: "",
              start: "",
              end: "",
              // A first job is most likely the current one.
              current: value.length === 0,
            },
          ])
        }
      >
        <Plus /> Job
      </Button>
    </div>
  );
}

export function CustomFieldsEditor({
  value,
  onChange,
}: {
  value: CustomField[];
  onChange: (value: CustomField[]) => void;
}) {
  const set = (i: number, patch: Partial<CustomField>) =>
    onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="flex flex-col gap-2">
      {value.map((f, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label="Label"
            placeholder="Label"
            maxLength={50}
            value={f.label}
            onChange={(e) => set(i, { label: e.target.value })}
            className="w-32 text-text"
          />
          <Input
            aria-label="Value"
            placeholder="Value"
            maxLength={500}
            value={f.value}
            onChange={(e) => set(i, { value: e.target.value })}
            className="min-w-0 flex-1 text-text"
          />
          <RemoveButton
            label={`Remove ${f.label || "field"}`}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => onChange([...value, { label: "", value: "" }])}
      >
        <Plus /> Field
      </Button>
    </div>
  );
}

// --- Tags ------------------------------------------------------------------------

/** Order of the tag rows on the profile and in the tag filter. */
export const TAG_KINDS: { kind: TagKind; title: string }[] = (
  ["like", "dislike", "hobby"] as const
).map((kind) => ({ kind, title: TAG_META[kind].label }));

/** One kind's chips with inline add (Enter) and remove; suggestions from other people. */
export function TagRow({
  kind,
  tags,
  onChange,
}: {
  kind: TagKind;
  tags: TagEntry[];
  onChange: (tags: TagEntry[]) => void;
}) {
  const title = TAG_META[kind].label;
  const listId = useId();
  const [draft, setDraft] = useState("");
  const mine = tags.filter((t) => t.kind === kind);
  const suggestions = (useTagSuggestions(kind).data ?? []).filter(
    (s) => !mine.some((t) => t.value.toLowerCase() === s.value.toLowerCase()),
  );
  const add = () => {
    const value = draft.trim();
    setDraft("");
    if (
      !value ||
      mine.some((t) => t.value.toLowerCase() === value.toLowerCase())
    )
      return;
    onChange([...tags, { kind, value }]);
  };
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-meta font-medium text-muted-text">{title}</h3>
      <ul className="flex flex-wrap items-center gap-2">
        {mine.map((t) => (
          <li key={t.value}>
            <TagChip
              kind={kind}
              value={t.value}
              onRemove={() => onChange(tags.filter((x) => x !== t))}
              className="h-9 lg:h-7"
            />
          </li>
        ))}
        <li>
          {/* 36px tall like the chips; the label's ::after keeps a 48dp hit area. */}
          <label className="relative flex h-9 w-28 items-center gap-1 rounded-full border border-dashed border-strong px-2.5 text-muted-text after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-within:border-solid focus-within:ring-2 focus-within:ring-ring lg:h-7 lg:after:hidden">
            <Plus className="size-3.5 shrink-0" aria-hidden />
            <input
              aria-label={`Add to ${title.toLowerCase()}`}
              placeholder="Add"
              list={listId}
              maxLength={50}
              value={draft}
              enterKeyHint="done"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  add();
                }
              }}
              onBlur={add}
              className="relative z-10 min-w-0 flex-1 bg-transparent text-meta text-text outline-none placeholder:text-muted-text"
            />
          </label>
          <datalist id={listId}>
            {suggestions.slice(0, 20).map((s) => (
              <option key={s.value} value={s.value} />
            ))}
          </datalist>
        </li>
      </ul>
    </div>
  );
}

"use client";

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { SpaceDot } from "@/components/space";
import { TAG_META, TagChip } from "@/components/tag-chip";
import { Input } from "@/components/ui/input";
import { useSpaces } from "@/features/spaces/api";
import type { TagEntry, TagKind } from "@/lib/api";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";
import { useTagSuggestions } from "./api";

import { Select } from "./editor-parts";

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
 * Draft → API body. Day and month together, or nothing (decision 23), and a
 * real date: offline the server can't say so while the form is open.
 */
export function birthdayFromDraft(d: BirthdayDraft):
  | {
      ok: true;
      value: { day: number; month: number; year: number | null } | null;
    }
  | { ok: false; error: string } {
  if (!d.day && !d.month && !d.year) return { ok: true, value: null };
  if (!d.day || !d.month) return { ok: false, error: "Pick a day and a month" };
  const [day, month] = [Number(d.day), Number(d.month)];
  const year = d.year ? Number(d.year) : null;
  if (year !== null && (year < 1900 || year > 2100))
    return { ok: false, error: "Use a year like 1999" };
  // 2000 is a leap year: Feb 29 is fine when the year is unknown.
  const date = new Date(Date.UTC(year ?? 2000, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    return { ok: false, error: "That day doesn’t exist" };
  return {
    ok: true,
    value: { day, month, year },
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

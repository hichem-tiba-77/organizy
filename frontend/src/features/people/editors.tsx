"use client";

import { Plus, Star, Trash2 } from "lucide-react";
import { useId, useState } from "react";

import { SpaceDot } from "@/components/space";
import { TAG_META, TagChip } from "@/components/tag-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSpaces } from "@/features/spaces/api";
import type { FamilyEntry, TagEntry, TagKind } from "@/lib/api";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

import { useTagSuggestions, type CustomField } from "./api";
import { RELATIONS, setMain, type ContactDraft } from "./logic";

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

export function ContactsEditor({
  value,
  onChange,
}: {
  value: ContactDraft[];
  onChange: (value: ContactDraft[]) => void;
}) {
  const set = (i: number, patch: Partial<ContactDraft>) =>
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const add = (kind: ContactDraft["kind"]) =>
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
      {value.map((c, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-lg bg-muted p-2">
          <div className="flex items-center gap-2">
            <Input
              aria-label={c.kind === "email" ? "Email" : "Phone"}
              type={c.kind === "email" ? "email" : "tel"}
              inputMode={c.kind === "email" ? "email" : "tel"}
              placeholder={c.kind === "email" ? "name@example.com" : "Phone"}
              value={c.value}
              onChange={(e) => set(i, { value: e.target.value })}
              className="flex-1 bg-surface text-text"
            />
            <RemoveButton
              label={`Remove ${c.value.trim() || c.kind}`}
              onClick={() => {
                const rest = value.filter((_, j) => j !== i);
                // Keep a main one of that kind if any is left.
                const other = rest.findIndex((o) => o.kind === c.kind);
                onChange(c.is_main && other >= 0 ? setMain(rest, other) : rest);
              }}
            />
          </div>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Label"
              placeholder="Label (personal, work…)"
              maxLength={50}
              value={c.label ?? ""}
              onChange={(e) => set(i, { label: e.target.value || null })}
              className="flex-1 bg-surface text-text"
            />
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
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => add("phone")}>
          <Plus /> Phone
        </Button>
        <Button type="button" variant="outline" onClick={() => add("email")}>
          <Plus /> Email
        </Button>
      </div>
    </div>
  );
}

export function FamilyEditor({
  value,
  onChange,
}: {
  value: FamilyEntry[];
  onChange: (value: FamilyEntry[]) => void;
}) {
  const set = (i: number, patch: Partial<FamilyEntry>) =>
    onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="flex flex-col gap-2">
      {value.map((f, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label="Name"
            placeholder="Name"
            maxLength={120}
            value={f.name}
            onChange={(e) => set(i, { name: e.target.value })}
            className="min-w-0 flex-1 text-text"
          />
          <Select
            aria-label="Relation"
            value={f.relation}
            onChange={(e) =>
              set(i, { relation: e.target.value as FamilyEntry["relation"] })
            }
            className="w-28 capitalize"
          >
            {RELATIONS.map((r) => (
              <option key={r} value={r} className="capitalize">
                {r}
              </option>
            ))}
          </Select>
          <RemoveButton
            label={`Remove ${f.name || "family member"}`}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => onChange([...value, { name: "", relation: "other" }])}
      >
        <Plus /> Family member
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

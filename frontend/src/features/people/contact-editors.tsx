"use client";

import { ChevronDown, Link2, Plus, Star } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useMeta } from "@/features/meta/api";
import type { FamilyEntry } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePeople } from "./api";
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

import { MORE_KINDS, RemoveButton, Select, rowCard } from "./editor-parts";

// --- Row lists -------------------------------------------------------------------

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
  // The row just added: its field takes the focus.
  const [fresh, setFresh] = useState(-1);
  const set = (i: number, patch: Partial<ContactDraft>) => {
    if (patch.value !== undefined) setTyped((t) => new Set(t).add(i));
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  };
  const add = (kind: ContactKind) => {
    setFresh(value.length);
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
  };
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
                  autoFocus={i === fresh}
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
export function RelationSelect({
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
  const [fresh, setFresh] = useState(-1);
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
              autoFocus={i === fresh}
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
        onClick={() => {
          setFresh(value.length);
          onChange([
            ...value,
            { name: "", relation: "friend", note: null, person_id: null },
          ]);
        }}
      >
        <Plus /> Add someone
      </Button>
    </div>
  );
}

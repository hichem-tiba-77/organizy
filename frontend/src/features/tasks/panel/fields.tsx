"use client";

import { Check, ChevronDown, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";

import { Avatar, AvatarStack } from "@/components/avatar";
import { DateField } from "@/components/date-field";
import {
  DueChip,
  PRIORITY_META,
  PriorityPill,
  STATUS_META,
  StatusPill,
} from "@/components/pills";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { usePeople } from "@/features/people/api";
import type { PersonCard, Priority, TaskStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * A 48px tap target around a compact pill (Android touch size, calm visuals).
 * forwardRef-free: React 19 passes ref as a prop, which Radix triggers need.
 */
export function PillButton({
  className,
  children,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "group/pill inline-flex h-12 shrink-0 items-center rounded-full focus-visible:outline-none lg:h-9",
        className,
      )}
      {...props}
    >
      <span className="inline-flex items-center gap-0.5 rounded-full ring-ring ring-offset-2 ring-offset-surface transition-opacity group-hover/pill:opacity-80 group-focus-visible/pill:ring-2">
        {children}
      </span>
    </button>
  );
}

/** A neutral pill for values that have no colour of their own (space, people, repeat). */
export function PlainPill({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full bg-surface-sunken px-2 text-micro font-medium whitespace-nowrap text-muted-text",
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUSES: TaskStatus[] = ["todo", "in_progress", "waiting", "done"];
const PRIORITIES: Priority[] = ["high", "medium", "low"];

export function StatusMenu({
  status,
  onChange,
}: {
  status: TaskStatus;
  onChange: (status: TaskStatus) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <PillButton aria-label={`Status: ${STATUS_META[status].label}. Change`}>
          <StatusPill status={status} className="pr-1.5" />
        </PillButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        <DropdownMenuLabel>Status</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={status}
          onValueChange={(v) => v !== status && onChange(v as TaskStatus)}
        >
          {STATUSES.map((s) => {
            const Icon = STATUS_META[s].icon;
            return (
              <DropdownMenuRadioItem
                key={s}
                value={s}
                className="min-h-12 lg:min-h-8"
              >
                <Icon aria-hidden /> {STATUS_META[s].label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PriorityMenu({
  priority,
  onChange,
}: {
  priority: Priority;
  onChange: (priority: Priority) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <PillButton
          aria-label={`Priority: ${PRIORITY_META[priority].label}. Change`}
        >
          <PriorityPill priority={priority} />
        </PillButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-40">
        <DropdownMenuLabel>Priority</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={priority}
          onValueChange={(v) => v !== priority && onChange(v as Priority)}
        >
          {PRIORITIES.map((p) => (
            <DropdownMenuRadioItem
              key={p}
              value={p}
              className="min-h-12 lg:min-h-8"
            >
              <PriorityPill priority={p} />
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DuePill({
  due,
  today,
  done,
  onChange,
}: {
  due: string | null;
  today: string | undefined;
  done: boolean;
  onChange: (due: string | null) => void;
}) {
  return (
    <DateField value={due} onChange={onChange} today={today} label="Due date">
      <PillButton aria-label={due ? `Due ${due}. Change` : "Add a due date"}>
        {due && today ? (
          <DueChip due={due} today={today} done={done} />
        ) : (
          <PlainPill>
            <ChevronDown className="size-3.5" aria-hidden /> Due date
          </PlainPill>
        )}
      </PillButton>
    </DateField>
  );
}

/** Search-and-tick list of people (fake names only in dev, real ones in prod). */
export function PeopleList({
  selected,
  onToggle,
  single = false,
}: {
  selected: string[];
  onToggle: (person: PersonCard) => void;
  single?: boolean;
}) {
  const { data: people = [], isPending } = usePeople();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle
      ? people.filter((p) =>
          `${p.full_name} ${p.nickname ?? ""}`.toLowerCase().includes(needle),
        )
      : people;
  }, [people, q]);
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
          aria-hidden
        />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search people"
          aria-label="Search people"
          className="pl-9"
        />
      </div>
      <ul
        role="listbox"
        aria-multiselectable={!single}
        aria-label="People"
        className="-mx-1 max-h-64 overflow-y-auto"
      >
        {isPending &&
          [0, 1, 2].map((i) => (
            <li
              key={i}
              className="flex min-h-12 items-center gap-3 px-2"
              aria-hidden
            >
              <Skeleton className="size-8 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </li>
          ))}
        {!isPending && shown.length === 0 && (
          <li className="px-2 py-3 text-meta text-muted-text">
            {people.length === 0 ? "No people yet." : "No match."}
          </li>
        )}
        {shown.map((p) => {
          const on = selected.includes(p.id);
          return (
            <li key={p.id} role="option" aria-selected={on}>
              <button
                type="button"
                onClick={() => onToggle(p)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-10"
              >
                <Avatar name={p.full_name} photoUrl={p.photo_url} size="sm" />
                <span className="min-w-0 flex-1 truncate">{p.full_name}</span>
                <Check
                  className={cn("size-4 text-primary", !on && "invisible")}
                  aria-hidden
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PeoplePill({
  personIds,
  onChange,
}: {
  personIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data: people = [] } = usePeople();
  const byId = new Map(people.map((p) => [p.id, p]));
  const linked = personIds.map((id) => ({
    id,
    name: byId.get(id)?.full_name ?? "Person",
    photoUrl: byId.get(id)?.photo_url,
  }));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <PillButton
          aria-label={
            linked.length
              ? `People: ${linked.map((p) => p.name).join(", ")}. Change`
              : "Link people"
          }
        >
          {linked.length ? (
            <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-surface-sunken pr-2 pl-1">
              <AvatarStack people={linked} size="xs" />
              {linked.length === 1 && (
                <span className="max-w-28 truncate text-micro font-medium">
                  {linked[0].name}
                </span>
              )}
            </span>
          ) : (
            <PlainPill>
              <UserPlus className="size-3.5" aria-hidden /> People
            </PlainPill>
          )}
        </PillButton>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
        <PeopleList
          selected={personIds}
          onToggle={(p) =>
            onChange(
              personIds.includes(p.id)
                ? personIds.filter((id) => id !== p.id)
                : [...personIds, p.id],
            )
          }
        />
      </PopoverContent>
    </Popover>
  );
}

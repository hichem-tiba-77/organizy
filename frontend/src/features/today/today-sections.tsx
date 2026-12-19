"use client";

import { Cake, MapPin } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { CheckButton } from "@/components/check-button";
import { RepeatIcon } from "@/components/pills";
import { SpaceDot } from "@/components/space";
import { useSpaceMap } from "@/features/spaces/api";
import {
  type AgendaBirthday,
  type EventItem,
  type RoutineItem,
} from "@/lib/api";
import { formatTime } from "@/lib/dates";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";
import { eventTimeRange } from "./logic";

// --- Sections ------------------------------------------------------------------

export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className="mb-8" aria-labelledby={id}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
        <h2 id={id} className="text-section font-semibold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Space dot + name (or another label) under a row's title. */
export function MetaLine({
  spaceId,
  text,
  archived,
}: {
  spaceId: string;
  text?: string;
  archived?: boolean;
}) {
  const space = useSpaceMap().get(spaceId);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-meta text-muted-text">
      <SpaceDot color={space?.color} />
      <span className="truncate">{text ?? space?.name ?? "Task"}</span>
      {archived && (
        <span className="shrink-0 rounded-full bg-muted px-1.5 text-micro">
          Archived space
        </span>
      )}
    </span>
  );
}

/** Birthdays, then events by time, on a thin vertical line through the dots. */
export function Timeline({
  birthdays,
  events,
  onEdit,
}: {
  birthdays: AgendaBirthday[];
  events: EventItem[];
  onEdit: (e: EventItem) => void;
}) {
  const spaces = useSpaceMap();
  // The line's x = row padding (0.5rem) + time column (3rem) + gap (0.75rem) + half a dot (0.625rem).
  return (
    <ol className="relative flex flex-col gap-1 before:absolute before:top-3 before:bottom-3 before:left-[4.875rem] before:w-px before:bg-subtle">
      {birthdays.map((b) => (
        <li key={b.person_id}>
          <Link
            href={`/people/${b.person_id}`}
            className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="w-12 text-meta font-semibold text-muted-text">
              All day
            </span>
            <span className="relative z-10 grid size-5 place-items-center rounded-full bg-surface">
              <Cake className="size-4 text-primary" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {b.nickname || b.full_name}’s birthday
              </span>
              {b.age !== null && (
                <span className="text-meta text-muted-text">Turns {b.age}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
      {events.map((e) => {
        const space = e.space_id ? spaces.get(e.space_id) : undefined;
        return (
          <li key={e.id}>
            <button
              type="button"
              onClick={() => onEdit(e)}
              // items-start: time and dot stay on a 2-line title's first line.
              className="flex min-h-14 w-full items-start gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="mt-0.5 w-12 text-meta font-semibold text-primary tabular-nums">
                {eventTimeRange(e.start_time, null)}
              </span>
              <span className="relative z-10 mt-0.5 grid size-5 place-items-center rounded-full bg-surface">
                <span
                  style={space ? spaceStyle(space.color) : undefined}
                  className={cn(
                    "size-2.5 rounded-full border-2 bg-surface",
                    space ? "border-space" : "border-primary",
                  )}
                  aria-hidden
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-medium break-words">
                  {e.title}
                </span>
                {(e.end_time || e.location || space) && (
                  <span className="flex items-center gap-1.5 text-meta text-muted-text">
                    {e.end_time && (
                      <span className="shrink-0 tabular-nums">
                        until {formatTime(e.end_time)}
                      </span>
                    )}
                    {e.location && (
                      <span className="flex min-w-0 items-center gap-1">
                        <MapPin className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">{e.location}</span>
                      </span>
                    )}
                    {space && (
                      // min-w-0, not shrink-0: a long space name is cut, not
                      // pushed past the screen edge.
                      <span className="min-w-0 truncate">{space.name}</span>
                    )}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The 22px check in a 48px box of its own (its hit area overlaps nothing). */
export function RowCheck(props: React.ComponentProps<typeof CheckButton>) {
  return (
    <span className="shrink-0 p-3">
      <CheckButton {...props} />
    </span>
  );
}

export function RoutineList({
  items,
  onCheck,
  onOpen,
  disabled,
}: {
  items: RoutineItem[];
  onCheck: (item: RoutineItem, done: boolean) => void;
  onOpen: (taskId: string) => void;
  disabled: boolean;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((r) => (
        <li
          key={r.task_id}
          className="flex min-h-16 items-center rounded-card border border-subtle bg-surface pr-3 pl-1 shadow-card"
        >
          <RowCheck
            checked={r.done}
            onChange={(done) => onCheck(r, done)}
            label={r.title}
            disabled={disabled}
          />
          <button
            type="button"
            onClick={() => onOpen(r.task_id)}
            className="flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded-lg py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "line-clamp-2 break-words",
                  r.done && "text-muted-text line-through",
                )}
              >
                {r.title}
              </span>
              <RepeatIcon className="shrink-0" />
            </span>
            <MetaLine spaceId={r.space_id} />
          </button>
        </li>
      ))}
    </ul>
  );
}

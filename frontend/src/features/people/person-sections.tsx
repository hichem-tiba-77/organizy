"use client";

import { Briefcase, Calendar, Link2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { TaskCard } from "@/components/task-card";
import { EventDialog } from "@/features/events/event-dialog";
import { useSpaceMap } from "@/features/spaces/api";
import { eventTimeRange } from "@/features/today/logic";
import { type EventItem, type Person } from "@/lib/api";
import { formatShortDate } from "@/lib/dates";
import { useOpenPanel } from "@/lib/panel";
import { cn } from "@/lib/utils";
import { useReplace } from "./api";
import { TAG_KINDS, TagRow } from "./editors";
import { jobYears, relationLabel } from "./logic";

import { Section, muted } from "./person-parts";

// --- Family and friends (decision 32), work (decision 34) ---------------------------

export function FamilySection({
  person,
  onEdit,
}: {
  person: Person;
  onEdit: () => void;
}) {
  const row = "-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2";
  return (
    <Section
      title="Family and friends"
      editLabel="Edit family and friends"
      onEdit={onEdit}
    >
      {person.family.length === 0 && person.linked_from.length === 0 ? (
        <p className={muted}>Parents, cousins, close friends…</p>
      ) : (
        <ul className="flex flex-col">
          {person.family.map((f, i) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{f.name}</span>
                    {f.person_id && (
                      <Link2
                        className="size-3.5 shrink-0 text-primary"
                        role="img"
                        aria-label="In your book"
                      />
                    )}
                  </span>
                  {f.note && (
                    <span className={cn(muted, "block truncate")}>
                      {f.note}
                    </span>
                  )}
                </span>
                <span className="shrink-0 rounded-full bg-surface-sunken px-2.5 py-0.5 text-micro font-medium text-muted-text dark:bg-surface-raised">
                  {relationLabel(f.relation)}
                </span>
              </>
            );
            return (
              <li key={i}>
                {f.person_id ? (
                  <Link
                    href={`/people/${f.person_id}`}
                    className={cn(
                      row,
                      "hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    )}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={row}>{body}</div>
                )}
              </li>
            );
          })}
          {/* Others who list this person ("Best friend of Rania"), read-only
              here: edit them from that person's profile. */}
          {person.linked_from.map((b) => (
            <li key={`from-${b.person_id}-${b.relation}`}>
              <Link
                href={`/people/${b.person_id}`}
                className={cn(
                  row,
                  "hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                )}
              >
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-muted-text">
                    {relationLabel(b.relation)} of{" "}
                  </span>
                  <span className="font-medium">{b.full_name}</span>
                </span>
                <Link2
                  className="size-3.5 shrink-0 text-primary"
                  role="img"
                  aria-label="In your book"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function WorkSection({
  person,
  onEdit,
}: {
  person: Person;
  onEdit: () => void;
}) {
  return (
    <Section title="Work" onEdit={onEdit}>
      {person.jobs.length === 0 ? (
        <p className={muted}>Where they work or worked, and as what.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {person.jobs.map((j, i) => {
            const years = jobYears(j);
            return (
              <li key={i} className="flex gap-3">
                <span
                  className={cn(
                    "mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg",
                    j.is_current
                      ? "bg-primary-soft text-primary-soft-fg"
                      : "bg-surface-sunken text-muted-text dark:bg-surface-raised",
                  )}
                  aria-hidden
                >
                  <Briefcase className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">
                    {j.role ?? j.company}
                  </p>
                  <p className={cn(muted, "break-words")}>
                    {[j.role ? j.company : null, years]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

export function TagsSection({ person }: { person: Person }) {
  const tags = useReplace(person.id, "tags");
  return (
    <Section title="Likes and hobbies">
      <div className="flex flex-col gap-4">
        {TAG_KINDS.map((k) => (
          <TagRow
            key={k.kind}
            kind={k.kind}
            tags={person.tags}
            onChange={(next) => tags.mutate(next)}
          />
        ))}
      </div>
    </Section>
  );
}

// --- Linked work -------------------------------------------------------------------

export function LinkedWork({
  person,
  today,
}: {
  person: Person;
  today: string | undefined;
}) {
  const openPanel = useOpenPanel();
  const spaces = useSpaceMap();
  const [event, setEvent] = useState<EventItem | null>(null);
  if (person.tasks.length === 0 && person.events.length === 0) return null;
  return (
    <>
      {person.tasks.length > 0 && (
        <Section title="Tasks">
          <ul className="flex flex-col gap-2">
            {person.tasks.map((task) => (
              <li key={task.id}>
                <TaskCard
                  task={task}
                  today={today}
                  onOpen={() => openPanel("task", task.id)}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {person.events.length > 0 && (
        <Section title="Events">
          <ul className="flex flex-col gap-1">
            {person.events.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setEvent(e)}
                  className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 text-left hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Calendar
                    className="size-4 shrink-0 text-muted-text"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {e.title}
                    </span>
                    <span className={cn("block truncate", muted)}>
                      {today ? formatShortDate(e.date, today) : e.date} ·{" "}
                      {eventTimeRange(e.start_time, e.end_time)}
                      {e.space_id && spaces.get(e.space_id)
                        ? ` · ${spaces.get(e.space_id)!.name}`
                        : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <EventDialog
        open={event !== null}
        onOpenChange={(open) => !open && setEvent(null)}
        event={event}
        date={event?.date ?? today ?? ""}
      />
    </>
  );
}

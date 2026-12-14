"use client";

import { BellRing, Hourglass, UserRound, X } from "lucide-react";
import { useState } from "react";

import { Avatar } from "@/components/avatar";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { usePeopleMap } from "@/features/people/api";
import { waitingFields } from "@/features/tasks/logic";
import type { TaskDetail } from "@/lib/api";
import { daysBetween, describeDue } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { PeopleList } from "./fields";

/** "Nudge today", "Nudge on Sun", "Nudge was due 3 d ago". */
export function nudgeLabel(nudge: string, today: string): string {
  const { label, tone } = describeDue(nudge, today);
  if (tone === "overdue") return `Nudge was due ${label.toLowerCase()}`;
  if (label === "Today" || label === "Tomorrow")
    return `Nudge ${label.toLowerCase()}`;
  return `Nudge on ${label}`;
}

type WaitingPatch = Partial<
  Pick<TaskDetail, "waiting_on_person_id" | "waiting_on_text" | "nudge_on">
>;

/**
 * Shown while the task is waiting: on whom (a person from People, or free text
 * such as an organisation) and when to nudge. Amber means waiting; the nudge
 * turns red only once its date has passed.
 */
export function WaitingBlock({
  task,
  today,
  onChange,
  live = false,
}: {
  task: Required<WaitingPatch>;
  today: string | undefined;
  onChange: (patch: WaitingPatch) => void;
  /** Report the free text on every keystroke (a form that saves later). */
  live?: boolean;
}) {
  const people = usePeopleMap();
  const person = task.waiting_on_person_id
    ? people.get(task.waiting_on_person_id)
    : undefined;
  const [mode, setMode] = useState<"person" | "text">(
    task.waiting_on_person_id ? "person" : "text",
  );
  const [text, setText] = useState(task.waiting_on_text ?? "");
  const [picking, setPicking] = useState(false);
  const late =
    !!task.nudge_on && !!today && daysBetween(today, task.nudge_on) < 0;

  const saveText = () => {
    if ((task.waiting_on_text ?? "") === text.trim()) return;
    onChange(waitingFields({ kind: "text", text }));
  };

  const tab = (value: "person" | "text", label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === value}
      onClick={() => setMode(value)}
      className={cn(
        "h-12 flex-1 rounded-md text-meta font-medium text-waiting-soft-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-8",
        mode === value && "bg-surface text-text shadow-card",
      )}
    >
      {label}
    </button>
  );

  return (
    <section
      aria-label="Waiting"
      className="flex flex-col gap-3 rounded-card bg-waiting-soft p-3"
    >
      <p className="flex items-center gap-2 text-meta font-semibold text-waiting-soft-fg">
        <Hourglass className="size-4" aria-hidden /> Waiting on
      </p>
      <div
        role="radiogroup"
        aria-label="Waiting on a person or something else"
        className="flex gap-1 rounded-lg bg-surface-sunken/60 p-1"
      >
        {tab("person", "A person")}
        {tab("text", "Something else")}
      </div>

      {mode === "person" ? (
        <Popover open={picking} onOpenChange={setPicking}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex min-h-12 items-center gap-3 rounded-lg bg-surface px-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {person ? (
                <>
                  <Avatar
                    name={person.full_name}
                    photoUrl={person.photo_url}
                    size="sm"
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {person.full_name}
                  </span>
                </>
              ) : (
                <>
                  <UserRound className="size-5 text-muted-text" aria-hidden />
                  <span className="flex-1 text-muted-text">
                    Choose a person
                  </span>
                </>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-80 max-w-[calc(100vw-2rem)]"
          >
            <PeopleList
              single
              selected={
                task.waiting_on_person_id ? [task.waiting_on_person_id] : []
              }
              onToggle={(p) => {
                onChange(waitingFields({ kind: "person", personId: p.id }));
                setText("");
                setPicking(false);
              }}
            />
          </PopoverContent>
        </Popover>
      ) : (
        <Input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (live)
              onChange(waitingFields({ kind: "text", text: e.target.value }));
          }}
          onBlur={saveText}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              saveText();
            }
          }}
          maxLength={200}
          placeholder="An organisation, an office…"
          aria-label="Waiting on"
          className="bg-surface"
        />
      )}

      <div className="flex items-center gap-2">
        <DateField
          value={task.nudge_on}
          onChange={(nudge_on) => onChange({ nudge_on })}
          today={today}
          label="Nudge on"
        >
          <button
            type="button"
            className={cn(
              "flex min-h-12 flex-1 items-center gap-2 rounded-lg bg-surface px-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-10",
              late && "text-danger-soft-fg",
            )}
          >
            <BellRing className="size-4 shrink-0" aria-hidden />
            <span className="flex-1">
              {task.nudge_on && today
                ? nudgeLabel(task.nudge_on, today)
                : "Set a nudge date"}
            </span>
            {late && (
              <span className="rounded-full bg-danger-soft px-2 text-micro font-medium">
                Late
              </span>
            )}
          </button>
        </DateField>
        {task.nudge_on && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Remove nudge date"
            onClick={() => onChange({ nudge_on: null })}
          >
            <X />
          </Button>
        )}
      </div>
    </section>
  );
}

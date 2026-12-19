"use client";

import { CalendarClock, ChevronRight, Hourglass, Repeat } from "lucide-react";
import { useState } from "react";
import Link from "next/link";

import { Avatar } from "@/components/avatar";
import { Card } from "@/components/card";
import { CheckButton } from "@/components/check-button";
import { DueChip, PriorityPill, StatusPill } from "@/components/pills";
import { ProgressBar, ProgressRing } from "@/components/progress";
import { SpaceIcon } from "@/components/space";
import type {
  DueItem,
  Space,
  SpaceSummary,
  Task,
  UpcomingBirthday,
  WaitingItem,
} from "@/lib/api";
import type { components } from "@/lib/api/schema";
import {
  describeDue,
  formatShortDate,
  formatTime,
  formatWeekdayShort,
} from "@/lib/dates";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

type TodayPreview = components["schemas"]["TodayPreview"];

/** Shared row layout: space colour bar, content, optional trailing slot. */
function RowCard({
  space,
  onOpen,
  leading,
  children,
  className,
}: {
  space?: Space;
  onOpen: () => void;
  leading?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      style={spaceStyle(space?.color)}
      className={cn(
        "relative flex items-start gap-3 overflow-hidden py-3 pr-3 pl-4 transition-shadow hover:shadow-panel",
        className,
      )}
    >
      <span className="absolute inset-y-0 left-0 w-1 bg-space" aria-hidden />
      {leading}
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 flex-col gap-2 text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none [&:focus-visible]:after:rounded-card [&:focus-visible]:after:ring-2 [&:focus-visible]:after:ring-ring"
      >
        {children}
      </button>
    </Card>
  );
}

/** Overdue / Today / This week item: a task, or a step shown with its task. */
export function DueItemCard({
  item,
  space,
  today,
  onOpen,
  onDone,
  canDone = true,
}: {
  item: DueItem;
  space?: Space;
  today: string;
  onOpen: () => void;
  onDone: () => void;
  /** false for waiting tasks: completing them would wipe their waiting data. */
  canDone?: boolean;
}) {
  const isStep = item.kind === "step";
  // Show the tick drawing for a moment, then let the list remove the card.
  const [checking, setChecking] = useState(false);
  const check = () => {
    if (checking) return;
    setChecking(true);
    window.setTimeout(onDone, 220);
  };
  return (
    <RowCard
      space={space}
      onOpen={onOpen}
      leading={
        canDone ? (
          <CheckButton
            checked={checking}
            onChange={check}
            label={
              isStep ? `Check step: ${item.title}` : `Mark done: ${item.title}`
            }
            className="relative z-10"
          />
        ) : (
          <span
            className="grid size-6 shrink-0 place-items-center text-waiting"
            aria-hidden
          >
            <Hourglass className="size-4" />
          </span>
        )
      }
    >
      <span className="flex flex-col">
        <span className="font-medium">{item.title}</span>
        {isStep && item.task_title && (
          <span className="truncate text-meta text-muted-text">
            Step of {item.task_title}
          </span>
        )}
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        <DueChip due={item.due_date} today={today} />
        {item.priority === "high" && <PriorityPill priority="high" />}
        {item.status === "waiting" && <StatusPill status="waiting" />}
        {space && (
          <span className="inline-flex items-center gap-1 text-micro text-muted-text">
            <SpaceIcon icon={space.icon} className="text-xs" />
            {space.name}
          </span>
        )}
        {!isStep && item.progress > 0 && (
          <span className="ml-auto text-micro text-muted-text tabular-nums">
            {item.progress}%
          </span>
        )}
      </span>
    </RowCard>
  );
}

/** A high-priority task with no date (the section title says "High priority"). */
export function ImportantTaskCard({
  task,
  space,
  onOpen,
}: {
  task: Task;
  space?: Space;
  onOpen: () => void;
}) {
  return (
    <RowCard space={space} onOpen={onOpen}>
      <span className="line-clamp-2 font-medium">{task.title}</span>
      <span className="flex flex-wrap items-center gap-1.5 text-micro text-muted-text">
        {space && <span className="truncate">{space.name}</span>}
        {task.steps_total > 0 && (
          <span className="ml-auto tabular-nums">
            {task.steps_total} {task.steps_total === 1 ? "step" : "steps"}
          </span>
        )}
      </span>
    </RowCard>
  );
}

/** Active task with its progress bar. */
export function ActiveTaskCard({
  task,
  space,
  today,
  onOpen,
}: {
  task: Task;
  space?: Space;
  today: string;
  onOpen: () => void;
}) {
  return (
    <RowCard space={space} onOpen={onOpen}>
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 font-medium">{task.title}</span>
        <span className="text-micro font-medium text-muted-text tabular-nums">
          {task.progress}%
        </span>
      </span>
      <ProgressBar value={task.progress} label={`${task.title} progress`} />
      <span className="flex flex-wrap items-center gap-1.5">
        <StatusPill status={task.status} />
        {task.due_date && <DueChip due={task.due_date} today={today} />}
        {task.steps_total > 0 && (
          <span className="ml-auto text-micro text-muted-text tabular-nums">
            {task.steps_done}/{task.steps_total} steps
          </span>
        )}
      </span>
    </RowCard>
  );
}

/** Waiting item; a passed nudge date turns it red. */
export function WaitingCard({
  item,
  space,
  today,
  onOpen,
}: {
  item: WaitingItem;
  space?: Space;
  today: string;
  onOpen: () => void;
}) {
  const nudge = item.nudge_on ? describeDue(item.nudge_on, today) : null;
  return (
    <RowCard
      space={space}
      onOpen={onOpen}
      className={cn(item.is_late && "ring-1 ring-danger/40")}
    >
      <span className="font-medium">{item.title}</span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
        <span className="inline-flex items-center gap-1 text-waiting-soft-fg">
          <Hourglass className="size-3.5" aria-hidden />
          {item.waiting_on_name ?? "Someone"}
        </span>
        {nudge && (
          <span
            className={cn(
              "inline-flex items-center gap-1",
              item.is_late ? "font-medium text-danger" : "text-muted-text",
            )}
          >
            <CalendarClock className="size-3.5" aria-hidden />
            {item.is_late
              ? `Nudge was due ${nudge.label.toLowerCase()}`
              : `Nudge ${nudge.label}`}
          </span>
        )}
      </span>
    </RowCard>
  );
}

export function BirthdayRow({
  b,
  today,
}: {
  b: UpcomingBirthday;
  today: string;
}) {
  const when =
    b.days_until === 0
      ? "Today 🎂"
      : b.days_until === 1
        ? "Tomorrow"
        : b.days_until < 7
          ? formatWeekdayShort(b.date)
          : formatShortDate(b.date, today);
  return (
    <Link
      href={`/people/${b.person_id}`}
      className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Avatar name={b.full_name} photoUrl={b.photo_url} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {b.nickname ?? b.full_name}
        </span>
        <span className="block text-meta text-muted-text">
          {b.age !== null ? `Turns ${b.age}` : "Birthday"} · {when}
        </span>
      </span>
    </Link>
  );
}

export function SpaceSummaryCard({ s }: { s: SpaceSummary }) {
  return (
    <Link
      href={`/spaces/${s.id}`}
      style={spaceStyle(s.color)}
      className="relative flex items-center gap-3 overflow-hidden rounded-card bg-surface p-3 pl-4 shadow-card transition-shadow hover:shadow-panel focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <ProgressRing
        value={s.average_progress ?? 0}
        size={44}
        stroke={4}
        label={`${s.name} progress`}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 font-medium">
          <span className="truncate">{s.name}</span>
          <SpaceIcon icon={s.icon} className="text-sm" />
        </span>
        <span className="block text-meta text-muted-text tabular-nums">
          {s.open_tasks === 0 ? "No open tasks" : `${s.open_tasks} open`}
        </span>
      </span>
    </Link>
  );
}

/** Next event, routine and first pins for today, linking to the Today page. */
export function TodayPreviewCard({ preview }: { preview: TodayPreview }) {
  const nextEvent = preview.events[0];
  const pins = preview.pins.slice(0, 3);
  const routineDone = preview.routine.filter((r) => r.done).length;
  const empty = !nextEvent && pins.length === 0 && preview.routine.length === 0;
  return (
    <Card className="flex flex-col gap-1 p-2">
      {empty && (
        <p className="px-2 py-3 text-meta text-muted-text">
          Nothing planned yet. Pin tasks to today from their cards.
        </p>
      )}
      {nextEvent && (
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="w-11 text-meta font-semibold text-primary tabular-nums">
            {formatTime(nextEvent.start_time)}
          </span>
          <span className="min-w-0 flex-1 truncate">{nextEvent.title}</span>
        </div>
      )}
      {preview.routine.length > 0 && (
        <div className="flex items-center gap-3 rounded-lg px-2 py-2 text-meta">
          <Repeat className="size-4 text-muted-text" aria-hidden />
          <span className="flex-1">Routine</span>
          <span className="text-muted-text tabular-nums">
            {routineDone}/{preview.routine.length}
          </span>
        </div>
      )}
      {pins.map((p) => (
        <div
          key={p.id}
          className="flex items-center gap-3 rounded-lg px-2 py-2"
        >
          <span
            className={cn(
              "size-4 shrink-0 rounded-full border-2",
              p.done ? "border-success bg-success" : "border-strong",
            )}
            aria-hidden
          />
          <span
            className={cn(
              "line-clamp-2 min-w-0 flex-1 break-words",
              p.done && "text-muted-text line-through",
            )}
          >
            {p.title}
          </span>
        </div>
      ))}
      <Link
        href="/today"
        className="mt-1 flex h-12 items-center justify-between rounded-lg px-2 text-meta font-medium text-primary hover:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-11"
      >
        Open Today
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </Card>
  );
}

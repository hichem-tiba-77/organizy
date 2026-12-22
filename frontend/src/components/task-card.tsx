"use client";

import { Hourglass } from "lucide-react";
import { useState } from "react";

import { AvatarStack } from "@/components/avatar";
import { Card } from "@/components/card";
import { CheckButton } from "@/components/check-button";
import { DueChip, PriorityPill, StatusPill } from "@/components/pills";
import { ProgressBar } from "@/components/progress";
import { usePeopleMap } from "@/features/people/api";
import { nudgeLabel } from "@/features/tasks/panel/waiting";
import { describeDue } from "@/lib/dates";
import type { Task } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Board card: title, progress bar, due chip, priority, status and people.
 * The colour comes from the enclosing spaceStyle (--space).
 */
export function TaskCard({
  task,
  today,
  onOpen,
  onDone,
  dragHandle,
  className,
  dragging,
}: {
  task: Task;
  today?: string;
  onOpen: () => void;
  /** Shows the round check in front, like on Home. */
  onDone?: () => void;
  dragHandle?: React.ReactNode;
  className?: string;
  dragging?: boolean;
}) {
  const people = usePeopleMap();
  const done = task.status === "done";
  const [checking, setChecking] = useState(false);
  // Waiting with a nudge date: shown like on Home, red once it has passed.
  const nudge =
    task.status === "waiting" && task.nudge_on && today
      ? {
          label: nudgeLabel(task.nudge_on, today),
          late: describeDue(task.nudge_on, today).tone === "overdue",
        }
      : null;
  const linked = task.person_ids.map((id) => ({
    id,
    name: people.get(id)?.full_name ?? "Person",
    photoUrl: people.get(id)?.photo_url,
  }));
  return (
    <Card
      className={cn(
        "relative flex items-start gap-3 p-3 transition-shadow hover:shadow-panel",
        dragging && "shadow-panel ring-2 ring-primary/40",
        done && "opacity-70",
        nudge?.late && "ring-1 ring-danger/40",
        className,
      )}
    >
      {onDone &&
        (task.status === "waiting" ? (
          // Not in one tap: it would clear what the task waits on.
          <span
            className="grid size-6 shrink-0 place-items-center text-waiting"
            aria-hidden
          >
            <Hourglass className="size-4" />
          </span>
        ) : (
          <CheckButton
            checked={checking}
            onChange={() => {
              if (checking) return;
              setChecking(true);
              window.setTimeout(onDone, 220);
            }}
            label={`Mark done: ${task.title}`}
            className="relative z-10"
          />
        ))}
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 flex-col gap-2.5 text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none [&:focus-visible]:after:rounded-card [&:focus-visible]:after:ring-2 [&:focus-visible]:after:ring-ring"
      >
        <span className="flex items-start gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 font-medium break-words",
              done && "line-through",
            )}
          >
            {task.title}
          </span>
          {task.priority !== "medium" && (
            <PriorityPill priority={task.priority} showLabel={false} />
          )}
        </span>
        {(task.steps_total > 0 || done) && (
          <span className="flex items-center gap-2">
            <ProgressBar
              value={task.progress}
              done={done}
              label={`${task.title} progress`}
            />
            <span className="w-9 text-right text-micro text-muted-text tabular-nums">
              {task.progress}%
            </span>
          </span>
        )}
        <span className="flex flex-wrap items-center gap-1.5">
          {task.status !== "todo" && <StatusPill status={task.status} />}
          {nudge && (
            <span
              className={cn(
                "text-micro",
                nudge.late ? "font-medium text-danger" : "text-muted-text",
              )}
            >
              {nudge.late ? `Late · ${nudge.label.toLowerCase()}` : nudge.label}
            </span>
          )}
          {task.due_date && today && (
            <DueChip due={task.due_date} today={today} done={done} />
          )}
          {task.steps_total > 0 && (
            <span className="text-micro text-muted-text tabular-nums">
              {task.steps_done}/{task.steps_total}
            </span>
          )}
          {linked.length > 0 && (
            <span className="ml-auto">
              <AvatarStack people={linked} />
            </span>
          )}
        </span>
      </button>
      {dragHandle}
    </Card>
  );
}

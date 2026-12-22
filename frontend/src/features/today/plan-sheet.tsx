"use client";

import { Check, ListChecks, Pin as PinIcon, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DueChip, PriorityPill, STATUS_META } from "@/components/pills";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { SpaceDot } from "@/components/space";
import { EmptyState, SkeletonList } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSpaceMap } from "@/features/spaces/api";
import { useOnline } from "@/lib/connection";
import { ApiError, type Task } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

import { useCreatePin, useDeletePin, usePlan } from "./api";
import { filterPlan } from "./logic";

/**
 * "Plan this day" (decision 37): open tasks worth pinning, grouped (overdue,
 * due, soon, nudges, high priority, in progress, then up to 30 others), with
 * a filter over that list. Tap Pin; the row stays and says "Pinned".
 */
export function PlanSheet({
  open,
  onOpenChange,
  date,
  dayLabel,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  /** "today", "tomorrow" or "Sat 12 Dec", for the title and the toast. */
  dayLabel: string;
  today: string;
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Plan ${dayLabel}`}
      description="Pin what you’ll work on. Overdue and due tasks come first."
    >
      {/* Mounted only while open: the list loads fresh every time. */}
      {open && (
        <>
          <PlanList date={date} dayLabel={dayLabel} today={today} />
          <div className="sticky -bottom-4 -mx-4 mt-4 -mb-4 border-t border-subtle bg-popover p-4 lg:static lg:mx-0 lg:mb-0 lg:border-0 lg:bg-transparent lg:p-0">
            <Button
              size="lg"
              className="w-full"
              onClick={() => onOpenChange(false)}
            >
              Done
            </Button>
          </div>
        </>
      )}
    </ResponsiveDialog>
  );
}

function PlanList({
  date,
  dayLabel,
  today,
}: {
  date: string;
  dayLabel: string;
  today: string;
}) {
  const plan = usePlan(date, true);
  const online = useOnline();
  const createPin = useCreatePin();
  const unpin = useDeletePin(date);
  const spaces = useSpaceMap();
  const [query, setQuery] = useState("");
  // task id -> pin id, for the "Pinned" state and Undo.
  const [pinned, setPinned] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState<Set<string>>(new Set());

  const mark = (taskId: string, pinId: string | null) =>
    setPinned((m) => {
      const next = new Map(m);
      if (pinId) next.set(taskId, pinId);
      else next.delete(taskId);
      return next;
    });

  const pin = (task: Task) => {
    if (busy.has(task.id) || pinned.has(task.id)) return;
    setBusy((b) => new Set(b).add(task.id));
    createPin
      .mutateAsync({ date, task_id: task.id })
      .then((p) => {
        haptic(8);
        mark(task.id, p.id);
        // One toast that the next pin replaces: a stack would cover the list.
        toast.success(`Pinned “${task.title}” to ${dayLabel}`, {
          id: "plan-pin",
          action: {
            label: "Undo",
            onClick: () =>
              unpin
                .mutateAsync(p.id)
                .then(() => mark(task.id, null))
                .catch(() => {}), // the global error toast explains it
          },
        });
      })
      .catch((e) =>
        toast.error(
          e instanceof ApiError && e.status === 409
            ? `Already pinned to ${dayLabel}`
            : e.message,
        ),
      )
      .finally(() =>
        setBusy((b) => {
          const next = new Set(b);
          next.delete(task.id);
          return next;
        }),
      );
  };

  if (plan.isPending && !online)
    return (
      <EmptyState
        icon={ListChecks}
        title="This list needs a connection"
        hint="Offline, open a task and pin it to Today from there."
      />
    );
  if (plan.isPending) return <SkeletonList count={3} />;
  if (plan.isError)
    return (
      <EmptyState
        icon={ListChecks}
        title="The list didn’t load"
        hint={plan.error.message}
        action={<Button onClick={() => plan.refetch()}>Try again</Button>}
      />
    );

  const groups = filterPlan(plan.data, query);
  const total = Object.values(plan.data).reduce((n, g) => n + g.length, 0);

  return (
    <div className="flex flex-col gap-4">
      {total > 0 && (
        <label className="relative block">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-text"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a task"
            aria-label="Find a task to pin"
            enterKeyHint="search"
            className="pl-9 text-text"
          />
        </label>
      )}
      {total === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="Nothing left to plan"
          hint="Every open task is already pinned to this day, or there are none."
        />
      ) : groups.length === 0 ? (
        <p className="py-6 text-center text-meta text-muted-text">
          No open task matches “{query.trim()}”.
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.key} aria-label={g.label}>
            <h3
              className={cn(
                "mb-1 text-meta font-semibold",
                g.key === "overdue" ? "text-danger-soft-fg" : "text-muted-text",
              )}
            >
              {g.label}{" "}
              <span className="font-normal tabular-nums">
                · {g.tasks.length}
              </span>
            </h3>
            <ul className="flex flex-col">
              {g.tasks.map((t) => {
                const done = pinned.has(t.id);
                const space = spaces.get(t.space_id);
                return (
                  <li
                    key={t.id}
                    className="flex min-h-14 items-center gap-2 border-b border-subtle py-1 last:border-0"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="line-clamp-2 break-words">
                        {t.title}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-meta text-muted-text">
                        <SpaceDot color={space?.color} />
                        <span className="max-w-40 truncate">{space?.name}</span>
                        {t.due_date && (
                          <DueChip due={t.due_date} today={today} />
                        )}
                        {t.priority === "high" && (
                          <PriorityPill priority="high" />
                        )}
                        {t.status === "waiting" && (
                          <span
                            className={cn(
                              "inline-flex h-6 max-w-48 items-center rounded-full px-2 text-micro font-medium",
                              STATUS_META.waiting.className,
                            )}
                          >
                            <span className="truncate">
                              Waiting
                              {t.waiting_on_text
                                ? ` · ${t.waiting_on_text}`
                                : ""}
                            </span>
                          </span>
                        )}
                      </span>
                    </div>
                    {/* aria-disabled, not disabled: the row keeps keyboard focus
                        and its "Pinned" state stays readable (not faded). */}
                    <Button
                      variant={done ? "ghost" : "outline"}
                      className={cn(
                        "h-12 shrink-0 gap-1.5 lg:h-9",
                        done &&
                          "bg-success-soft text-success-soft-fg hover:bg-success-soft",
                      )}
                      aria-disabled={done || busy.has(t.id)}
                      onClick={() => pin(t)}
                      aria-label={done ? `${t.title} pinned` : `Pin ${t.title}`}
                    >
                      {done ? (
                        <>
                          <Check /> Pinned
                        </>
                      ) : (
                        <>
                          <PinIcon /> Pin
                        </>
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

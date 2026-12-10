import { cn } from "@/lib/utils";
import {
  CalendarDays,
  Circle,
  CircleCheck,
  CircleDot,
  Flag,
  Hourglass,
  Repeat,
  type LucideIcon,
} from "lucide-react";

import type { Priority, TaskStatus } from "@/lib/api";
import { describeDue, type DueTone } from "@/lib/dates";

const pill =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-micro font-medium whitespace-nowrap";

export const STATUS_META: Record<
  TaskStatus,
  { label: string; icon: LucideIcon; className: string }
> = {
  todo: {
    label: "To do",
    icon: Circle,
    className: "bg-surface-sunken text-muted-text",
  },
  in_progress: {
    label: "In progress",
    icon: CircleDot,
    className: "bg-primary-soft text-primary-soft-fg",
  },
  waiting: {
    label: "Waiting",
    icon: Hourglass,
    className: "bg-waiting-soft text-waiting-soft-fg",
  },
  done: {
    label: "Done",
    icon: CircleCheck,
    className: "bg-success-soft text-success-soft-fg",
  },
};

export function StatusPill({
  status,
  className,
}: {
  status: TaskStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span className={cn(pill, meta.className, className)}>
      <Icon className="size-3.5" aria-hidden />
      {meta.label}
    </span>
  );
}

export const PRIORITY_META: Record<
  Priority,
  { label: string; className: string }
> = {
  low: { label: "Low", className: "text-faint" },
  medium: { label: "Medium", className: "text-muted-text" },
  high: { label: "High", className: "text-text [&_svg]:fill-current" },
};

/** Flag in three intensities. Neutral on purpose: red is reserved for overdue. */
export function PriorityPill({
  priority,
  showLabel = true,
  className,
}: {
  priority: Priority;
  showLabel?: boolean;
  className?: string;
}) {
  const meta = PRIORITY_META[priority];
  return (
    <span className={cn(pill, "bg-surface-sunken", meta.className, className)}>
      <Flag className="size-3.5" aria-hidden />
      {showLabel ? (
        meta.label
      ) : (
        <span className="sr-only">{meta.label} priority</span>
      )}
    </span>
  );
}

const DUE_TONE: Record<DueTone, string> = {
  overdue: "bg-danger-soft text-danger-soft-fg",
  today: "bg-primary-soft text-primary-soft-fg",
  soon: "bg-surface-sunken text-text",
  later: "bg-surface-sunken text-muted-text",
};

/**
 * Due date chip; red only when overdue (never for done items).
 * Display-only comparison against the server's today (decision 32 in PROPOSAL.md):
 * the overdue/today/week lists themselves come from the backend.
 */
export function DueChip({
  due,
  today,
  done,
  className,
}: {
  due: string;
  today: string;
  done?: boolean;
  className?: string;
}) {
  const { label, tone } = describeDue(due, today, done);
  return (
    <span
      className={cn(pill, "tabular-nums", DUE_TONE[tone], className)}
      title={due}
    >
      <CalendarDays className="size-3.5" aria-hidden />
      {label}
      {tone === "overdue" && <span className="sr-only"> (overdue)</span>}
    </span>
  );
}

export const WEIGHT_LABEL: Record<number, { short: string; long: string }> = {
  1: { short: "S", long: "Small" },
  2: { short: "M", long: "Medium" },
  3: { short: "L", long: "Large" },
};

/** S / M / L step weight. */
export function WeightChip({
  weight,
  className,
}: {
  weight: number;
  className?: string;
}) {
  const w = WEIGHT_LABEL[weight] ?? WEIGHT_LABEL[1];
  return (
    <span
      className={cn(
        "inline-grid size-6 place-items-center rounded-md bg-surface-sunken text-micro font-semibold text-muted-text",
        className,
      )}
      title={w.long}
    >
      <span aria-hidden>{w.short}</span>
      <span className="sr-only">Weight: {w.long}</span>
    </span>
  );
}

export function RepeatIcon({ className }: { className?: string }) {
  return (
    <Repeat
      className={cn("size-3.5 text-muted-text", className)}
      aria-label="Recurring"
    />
  );
}

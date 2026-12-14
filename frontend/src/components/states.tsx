import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";

/** A small section (sidebar list, a block on a page) failed to load: say so
 * and offer a retry, instead of looking empty. Big screens use EmptyState. */
export function InlineError({
  what,
  onRetry,
  className,
}: {
  what: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <p
      role="alert"
      className={cn(
        "flex flex-wrap items-center gap-x-2 text-meta text-muted-text",
        className,
      )}
    >
      {what} didn’t load.
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-12 items-center rounded-md px-1 font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-8"
      >
        Try again
      </button>
    </p>
  );
}

/** Friendly empty state: icon, one line, and an action. Never a blank screen. */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-card border border-dashed border-strong px-6 py-8 text-center",
        className,
      )}
    >
      <span className="mb-1 grid size-12 place-items-center rounded-full bg-primary-soft text-primary-soft-fg">
        <Icon className="size-6" aria-hidden />
      </span>
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-xs text-meta text-muted-text">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Placeholder card while a list loads (skeletons, not spinners). */
export function SkeletonCard({
  lines = 2,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("rounded-card bg-surface p-4 shadow-card", className)}
      aria-hidden
    >
      <Skeleton className="mb-3 h-4 w-2/3" />
      {Array.from({ length: lines - 1 }, (_, i) => (
        <Skeleton key={i} className="mb-2 h-3 w-1/2 last:mb-0" />
      ))}
    </div>
  );
}

export function SkeletonList({
  count = 3,
  lines = 2,
}: {
  count?: number;
  lines?: number;
}) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} lines={lines} />
      ))}
    </div>
  );
}

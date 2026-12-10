import { cn } from "@/lib/utils";

/** The Organizy mark: stacked rounded blocks (spaces → tasks). */
export function AppMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-[10px] bg-primary text-primary-fg",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none">
        <rect x="4" y="4" width="7" height="7" rx="2" fill="currentColor" />
        <rect
          x="13"
          y="4"
          width="7"
          height="7"
          rx="2"
          fill="currentColor"
          opacity=".55"
        />
        <rect
          x="4"
          y="13"
          width="7"
          height="7"
          rx="2"
          fill="currentColor"
          opacity=".55"
        />
        <path
          d="m14 16.5 2 2 3.5-4"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

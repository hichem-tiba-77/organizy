import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";

/** The base surface: 14px radius, soft shadow in light, hairline in dark. */
export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("rounded-card bg-surface shadow-card", className)}
      {...props}
    />
  );
}

/** Section heading with an optional count and trailing action. */
export function SectionHeader({
  title,
  count,
  action,
  className,
  id,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div className={cn("mb-3 flex min-h-8 items-center gap-2", className)}>
      <h2 id={id} className="text-section font-semibold">
        {title}
      </h2>
      {count !== undefined && (
        <span className="rounded-full bg-surface-sunken px-2 text-micro font-medium text-muted-text tabular-nums">
          {count}
        </span>
      )}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}

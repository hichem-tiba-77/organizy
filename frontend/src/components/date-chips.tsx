"use client";

import { cn } from "@/lib/utils";

import { addDays } from "@/lib/dates";

/** Quick due-date chips: none / today / tomorrow / next week, relative to the server's today. */
export function DateChips({
  value,
  onChange,
  today,
  label = "Due date",
  allowNone = true,
}: {
  value: string | null;
  onChange: (date: string | null) => void;
  today: string | undefined;
  label?: string;
  allowNone?: boolean;
}) {
  const options: { label: string; value: string | null }[] = [
    ...(allowNone ? [{ label: "No date", value: null }] : []),
    ...(today
      ? [
          { label: "Today", value: today },
          { label: "Tomorrow", value: addDays(today, 1) },
          { label: "Next week", value: addDays(today, 7) },
        ]
      : []),
  ];
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-12 rounded-full border px-3 text-meta font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-10",
              selected
                ? "border-transparent bg-primary-soft text-primary-soft-fg"
                : "border-subtle bg-surface text-muted-text hover:text-text",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

"use client";

import { CalendarDays } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { DateField } from "@/components/date-field";
import { useSamePage } from "@/lib/same-page";
import { cn } from "@/lib/utils";
import { useAgendaOverview } from "./api";
import { dayChips, dayState } from "./logic";

export const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The viewed day lives in ?date= (so a reload keeps it); no param = today. */
export function useViewedDate(today: string | undefined) {
  const params = useSearchParams();
  const samePage = useSamePage();
  const pathname = usePathname();
  const raw = params.get("date");
  const date = raw && ISO.test(raw) ? raw : today;
  const setDate = (next: string) => {
    const q = new URLSearchParams(params.toString());
    if (next === today) q.delete("date");
    else q.set("date", next);
    const s = q.toString();
    // Replace, not push: switching days shouldn't fill the Back history.
    samePage.replace(s ? `${pathname}?${s}` : pathname);
  };
  return [date, setDate] as const;
}

// --- Day strip -----------------------------------------------------------------

export function DayStrip({
  today,
  value,
  onChange,
}: {
  today: string;
  value: string;
  onChange: (date: string) => void;
}) {
  const overview = useAgendaOverview(today, 7);
  const byDate = new Map(overview.data?.map((o) => [o.date, o]));
  const chips = dayChips(today, 7);
  const outside = !chips.some((c) => c.date === value);
  return (
    <div className="-mx-4 mb-6 flex items-center gap-2 lg:mx-0">
      <div
        role="group"
        aria-label="Day"
        className="flex snap-x snap-mandatory scroll-px-4 [scrollbar-width:none] gap-2 overflow-x-auto px-4 pb-1 lg:px-0"
      >
        {chips.map((c) => {
          const selected = c.date === value;
          const state = dayState(byDate.get(c.date));
          return (
            <button
              key={c.date}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(c.date)}
              className={cn(
                "relative flex h-16 min-w-16 shrink-0 snap-start flex-col items-center justify-center gap-0.5 rounded-xl border px-3 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                selected
                  ? "border-transparent bg-primary text-primary-fg"
                  : "border-subtle bg-surface hover:bg-muted",
              )}
            >
              <span className="text-meta font-semibold whitespace-nowrap">
                {c.label}
              </span>
              <span
                className={cn(
                  "flex items-center gap-1 text-micro whitespace-nowrap tabular-nums",
                  selected ? "text-primary-fg/85" : "text-muted-text",
                )}
              >
                {c.sub}
                {state !== "empty" && (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        "size-1.5 rounded-full",
                        state === "done"
                          ? "bg-success"
                          : selected
                            ? "bg-primary-fg"
                            : "bg-primary",
                      )}
                    />
                    <span className="sr-only">
                      {state === "done" ? ", all done" : ", has plans"}
                    </span>
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <DateField
        value={value}
        onChange={(d) => d && onChange(d)}
        today={today}
        label="Pick a day"
        clearable={false}
      >
        <button
          type="button"
          aria-label="Pick a day"
          aria-pressed={outside}
          className={cn(
            "mr-4 grid h-16 w-12 shrink-0 place-items-center rounded-xl border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:mr-0",
            outside
              ? "border-transparent bg-primary text-primary-fg"
              : "border-subtle bg-surface text-muted-text hover:bg-muted",
          )}
        >
          <CalendarDays className="size-5" aria-hidden />
        </button>
      </DateField>
    </div>
  );
}

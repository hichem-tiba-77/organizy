"use client";

import { useState } from "react";

import { DateChips } from "@/components/date-chips";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useMeta } from "@/features/meta/api";

const WEEKDAY_INDEX: Record<string, 0 | 1 | 2 | 3 | 4 | 5 | 6> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

/** "2026-12-10" -> a local Date for the day picker (it works in local time). */
function toLocal(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function fromLocal(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/**
 * Pick a plain date: quick chips (relative to the server's today) and a month
 * calendar. `children` is the trigger; without one the popover opens from an
 * anchor at the end of its parent (controlled with `open`).
 */
export function DateField({
  value,
  onChange,
  today,
  label,
  children,
  open,
  onOpenChange,
  align = "start",
  clearable = true,
  past = false,
}: {
  value: string | null;
  onChange: (date: string | null) => void;
  today: string | undefined;
  label: string;
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end" | "center";
  /** Offer "No date" (off where a day is always needed, e.g. Today's day picker). */
  clearable?: boolean;
  /** Something that already happened (a contact log): past chips, no future days. */
  past?: boolean;
}) {
  const weekStart = WEEKDAY_INDEX[useMeta().data?.week_start ?? "sunday"] ?? 0;
  const [innerOpen, setInnerOpen] = useState(false);
  const isOpen = open ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const pick = (date: string | null) => {
    onChange(date);
    setOpen(false);
  };
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      {children ? (
        <PopoverTrigger asChild>{children}</PopoverTrigger>
      ) : (
        <PopoverAnchor className="absolute right-0 bottom-0" />
      )}
      <PopoverContent
        align={align}
        aria-label={label}
        className="w-auto max-w-[calc(100vw-2rem)] gap-3 p-3"
      >
        <DateChips
          value={value}
          onChange={pick}
          today={today}
          label={label}
          allowNone={clearable}
          past={past}
        />
        <Calendar
          mode="single"
          selected={value ? toLocal(value) : undefined}
          defaultMonth={
            value || today ? toLocal((value ?? today) as string) : undefined
          }
          onSelect={(d) => pick(d ? fromLocal(d) : null)}
          weekStartsOn={weekStart}
          disabled={past && today ? { after: toLocal(today) } : undefined}
          className="mx-auto p-0 [--cell-size:--spacing(11)] lg:[--cell-size:--spacing(9)]"
        />
      </PopoverContent>
    </Popover>
  );
}

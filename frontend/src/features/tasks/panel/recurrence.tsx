"use client";

import { CalendarDays, Repeat } from "lucide-react";
import { useState } from "react";

import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  draftFromRule,
  ruleFromDraft,
  type Frequency,
  type RuleDraft,
} from "@/features/tasks/logic";
import type { Recurrence, RecurrenceIn } from "@/lib/api";
import { formatShortDate } from "@/lib/dates";
import { useMeta } from "@/features/meta/api";
import { describeRecurrence, weekdaysFrom } from "@/lib/recurrence";
import { cn } from "@/lib/utils";

const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

const segment = (on: boolean) =>
  cn(
    "h-12 flex-1 rounded-md text-meta font-medium text-muted-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-8",
    on &&
      "bg-surface text-text shadow-card dark:bg-surface-raised dark:ring-1 dark:ring-strong",
  );

function DateButton({
  label,
  value,
  today,
  onChange,
}: {
  label: string;
  value: string | null;
  today: string | undefined;
  onChange: (date: string | null) => void;
}) {
  return (
    <DateField value={value} onChange={onChange} today={today} label={label}>
      <button
        type="button"
        className="flex min-h-12 flex-1 flex-col justify-center rounded-lg border border-subtle bg-surface px-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-10"
      >
        <span className="text-micro text-muted-text">{label}</span>
        <span className="flex items-center gap-1.5 text-meta tabular-nums">
          <CalendarDays className="size-3.5 text-faint" aria-hidden />
          {value && today ? formatShortDate(value, today) : "Any"}
        </span>
      </button>
    </DateField>
  );
}

/**
 * The repeat rule: daily, chosen weekdays (one day = weekly) or monthly on day N,
 * with optional start/end dates. The server decides which days it falls on.
 */
export function RecurrenceEditor({
  rule,
  today,
  onSave,
  onStop,
  onCancel,
  pending,
}: {
  /** null when making a one-off task repeat. */
  rule: Recurrence | null;
  today: string | undefined;
  onSave: (rule: RecurrenceIn) => void;
  onStop?: () => void;
  onCancel?: () => void;
  pending?: boolean;
}) {
  const weekStart = useMeta().data?.week_start;
  const [draft, setDraft] = useState<RuleDraft>(() =>
    draftFromRule(rule, weekStart),
  );
  const result = ruleFromDraft(draft);
  const saved = rule ? ruleFromDraft(draftFromRule(rule)) : null;
  const dirty =
    !rule ||
    !saved?.ok ||
    !result.ok ||
    JSON.stringify(result.rule) !== JSON.stringify(saved.rule);
  const set = (patch: Partial<RuleDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));

  return (
    <section aria-labelledby="h-repeat" className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-2">
        <Repeat className="size-4 text-muted-text" aria-hidden />
        <h3 id="h-repeat" className="text-section font-semibold">
          Repeats
        </h3>
        {/* Preview of the new rule while editing (the pill shows the saved one). */}
        {result.ok && dirty && (
          <span className="ml-auto text-meta text-muted-text">
            {describeRecurrence(result.rule, weekStart)}
          </span>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label="How often"
        className="flex gap-1 rounded-lg bg-surface-sunken p-1"
      >
        {FREQUENCIES.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={draft.frequency === f.value}
            onClick={() => set({ frequency: f.value })}
            className={segment(draft.frequency === f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {draft.frequency === "weekly" && (
        <div role="group" aria-label="Days of the week" className="flex gap-1">
          {weekdaysFrom(weekStart).map((d) => {
            const on = draft.weekdays.includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  set({
                    weekdays: on
                      ? draft.weekdays.filter((w) => w !== d.value)
                      : [...draft.weekdays, d.value],
                  })
                }
                className={cn(
                  "h-12 min-w-0 flex-1 rounded-full border text-meta font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
                  on
                    ? "border-transparent bg-primary-soft text-primary-soft-fg"
                    : "border-subtle bg-surface text-muted-text",
                )}
              >
                {d.short.slice(0, 2)}
                <span className="sr-only">{d.short}</span>
              </button>
            );
          })}
        </div>
      )}

      {draft.frequency === "monthly" && (
        <label className="flex items-center gap-3 text-meta">
          <span className="text-muted-text">On day</span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            value={Number.isNaN(draft.monthDay) ? "" : draft.monthDay}
            onChange={(e) => set({ monthDay: e.target.valueAsNumber })}
            className="w-20 tabular-nums"
          />
          <span className="text-micro text-muted-text">
            Short months use their last day.
          </span>
        </label>
      )}

      <div className="flex gap-2">
        <DateButton
          label="Starts"
          value={draft.start}
          today={today}
          onChange={(start) => set({ start })}
        />
        <DateButton
          label="Ends"
          value={draft.end}
          today={today}
          onChange={(end) => set({ end })}
        />
      </div>

      {!result.ok && (
        <p role="alert" className="text-meta text-danger-soft-fg">
          {result.error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!result.ok || !dirty || pending}
          onClick={() => result.ok && onSave(result.rule)}
        >
          {rule ? "Save rule" : "Make it repeat"}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        {onStop && (
          <Button
            variant="ghost"
            className="ml-auto text-muted-text"
            onClick={onStop}
          >
            Stop repeating
          </Button>
        )}
      </div>
    </section>
  );
}

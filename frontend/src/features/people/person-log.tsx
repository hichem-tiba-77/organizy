"use client";

import {
  Calendar,
  ChevronDown,
  MoreVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DateField } from "@/components/date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type ContactLog, type LogKind, type Person } from "@/lib/api";
import { addDays, formatAgo, formatShortDate } from "@/lib/dates";
import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";
import { useAddLog, useDeleteLog, useUpdateLog, type LogDraft } from "./api";
import { LOG_META, logMeta } from "./contact-kinds";

import { Section, muted } from "./person-parts";
import { sheetActions } from "./person-edit";

// --- Contact log (decision 36) -------------------------------------------------------

/** Call / Meeting / Message / Other, as one row of chips (a radio group). */
export function KindChips({
  value,
  onChange,
}: {
  value: LogKind;
  onChange: (kind: LogKind) => void;
}) {
  return (
    // Four equal tiles, icon over label: one row at any width.
    <div
      role="radiogroup"
      aria-label="How you talked"
      className="grid grid-cols-4 gap-1.5"
    >
      {LOG_META.map(({ kind, label, icon: Icon }, i) => {
        const on = value === kind;
        return (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={on}
            // One Tab stop; arrow keys move the choice (a radio group).
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(kind)}
            onKeyDown={(e) => {
              const step =
                e.key === "ArrowRight" || e.key === "ArrowDown"
                  ? 1
                  : e.key === "ArrowLeft" || e.key === "ArrowUp"
                    ? -1
                    : 0;
              if (!step) return;
              e.preventDefault();
              const next = (i + step + LOG_META.length) % LOG_META.length;
              onChange(LOG_META[next].kind);
              const tiles =
                e.currentTarget.parentElement?.querySelectorAll("button");
              tiles?.[next]?.focus();
            }}
            className={cn(
              "flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 text-micro font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-12",
              on
                ? "border-transparent bg-primary-soft text-primary-soft-fg"
                : "border-subtle bg-surface text-muted-text hover:text-text",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="max-w-full truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type LogFormValue = {
  kind: LogKind;
  text: string;
  details: string;
  date: string | null;
};

/**
 * How, when, a one-line summary and the details of what was said. Used to log
 * a new contact and to edit one. No date means the server's today.
 */
export function LogForm({
  initial,
  today,
  submitLabel,
  pending,
  onSubmit,
  inSheet,
  collapsible,
}: {
  initial: LogFormValue;
  today: string | undefined;
  submitLabel: string;
  pending?: boolean;
  onSubmit: (value: LogFormValue) => Promise<unknown>;
  /** In the edit sheet: the actions stick to the bottom. */
  inSheet?: boolean;
  /** On the page: one line until you start, so the history stays close. */
  collapsible?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(!collapsible);
  const set = (patch: Partial<LogFormValue>) =>
    setValue((v) => ({ ...v, ...patch }));
  const dayLabel =
    !value.date || value.date === today
      ? "Today"
      : today && value.date === addDays(today, -1)
        ? "Yesterday"
        : today
          ? formatShortDate(value.date, today)
          : value.date;
  const close = () => {
    setValue(initial);
    if (collapsible) setOpen(false);
  };
  // A double tap on "Log it" must not log the conversation twice.
  const [once, saving] = useSingleFlight();
  const submit = () => {
    if (!value.text.trim() || pending) return;
    // On error, keep what was typed; the error toast says why.
    once(() => onSubmit(value).then(close));
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && collapsible && open) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <Input
        value={value.text}
        onChange={(e) => set({ text: e.target.value })}
        onFocus={() => setOpen(true)}
        maxLength={2000}
        placeholder={
          open ? "What did you talk about?" : "Log a call, meeting or message…"
        }
        aria-label="Summary"
        className="text-text"
      />
      {open && (
        <>
          <KindChips value={value.kind} onChange={(kind) => set({ kind })} />
          <Textarea
            value={value.details}
            onChange={(e) => set({ details: e.target.value })}
            rows={3}
            maxLength={10000}
            placeholder="Details: what was said, decisions, next steps (optional)"
            aria-label="Details"
            // In the sheet, a focused box scrolls clear of the sticky save bar.
            className={cn("resize-y text-text", inSheet && "scroll-mb-24")}
          />
          <div
            className={cn("flex items-center gap-2", inSheet && sheetActions)}
          >
            <DateField
              value={value.date ?? today ?? null}
              onChange={(date) => set({ date })}
              today={today}
              label="Date"
              past
              clearable={false}
            >
              <Button
                type="button"
                variant="ghost"
                className="gap-1.5 text-muted-text"
                aria-label={`Date: ${dayLabel}`}
              >
                <Calendar /> {dayLabel} <ChevronDown className="opacity-60" />
              </Button>
            </DateField>
            {collapsible && (
              <Button
                type="button"
                variant="ghost"
                className="ml-auto text-muted-text"
                onClick={close}
              >
                Cancel
              </Button>
            )}
            <Button
              type="submit"
              size={inSheet ? "lg" : "default"}
              className={cn("max-lg:flex-1", !collapsible && "ml-auto")}
              disabled={!value.text.trim() || pending || saving}
            >
              {submitLabel}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

export const draftOf = (v: LogFormValue): LogDraft => ({
  kind: v.kind,
  text: v.text.trim(),
  details: v.details.trim() || null,
  ...(v.date ? { date: v.date } : {}),
});

/** Long details fold after a few lines, with Show more. */
export function Details({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 4;
  return (
    <div className="mt-1">
      <p
        className={cn(
          "text-body break-words whitespace-pre-line text-text",
          long && !open && "line-clamp-4",
        )}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="-mx-1 min-h-12 rounded-md px-1 text-meta font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-0"
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

export function LogEntry({
  personId,
  log,
  today,
  onEdit,
}: {
  personId: string;
  log: ContactLog;
  today: string | undefined;
  onEdit: () => void;
}) {
  const remove = useDeleteLog(personId);
  const day = today ? formatShortDate(log.date, today) : log.date;
  const meta = logMeta(log.kind);
  const Icon = meta.icon;
  return (
    <li className="relative flex gap-1 pl-6">
      <span
        className="absolute top-0 -left-3 grid size-6 place-items-center rounded-full bg-primary-soft text-primary-soft-fg ring-4 ring-surface"
        aria-hidden
      >
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn(muted, "tabular-nums")}>
          {meta.label} · {day}
        </p>
        <p className="text-body font-medium break-words">{log.text}</p>
        {log.details && <Details text={log.details} />}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit or delete the ${log.kind === "other" ? "entry" : meta.label.toLowerCase()} on ${day}`}
            className="-mt-3 shrink-0 text-muted-text"
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="min-h-12 lg:min-h-8" onSelect={onEdit}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            className="min-h-12 lg:min-h-8"
            onSelect={() => {
              const toastId = `log-deleted-${log.id}`;
              const undo = remove(log, () => toast.dismiss(toastId));
              toast("Entry deleted", {
                id: toastId,
                action: {
                  label: "Undo",
                  onClick: () => {
                    if (!undo()) toast.error("Already deleted");
                  },
                },
              });
            }}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

export const EMPTY_LOG: LogFormValue = {
  kind: "call",
  text: "",
  details: "",
  date: null,
};

export function ContactLogSection({
  person,
  today,
}: {
  person: Person;
  today: string | undefined;
}) {
  const add = useAddLog(person.id);
  const update = useUpdateLog(person.id);
  const [editing, setEditing] = useState<ContactLog | null>(null);
  return (
    <Section
      title="Contact log"
      meta={
        person.last_contacted && today
          ? `Last ${formatAgo(person.last_contacted, today)}`
          : undefined
      }
    >
      <div className="mb-5">
        <LogForm
          initial={EMPTY_LOG}
          today={today}
          submitLabel="Log it"
          collapsible
          pending={add.isPending}
          onSubmit={(v) => add.mutateAsync(draftOf(v))}
        />
      </div>
      {person.contact_logs.length === 0 ? (
        <p className={muted}>
          Nothing logged yet. Note calls, meetings and messages here.
        </p>
      ) : (
        <ol className="ml-3 flex flex-col gap-5 border-l border-subtle">
          {person.contact_logs.map((log) => (
            <LogEntry
              key={log.id}
              personId={person.id}
              log={log}
              today={today}
              onEdit={() => setEditing(log)}
            />
          ))}
        </ol>
      )}
      <ResponsiveDialog
        guard
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title="Edit entry"
      >
        {editing && (
          <LogForm
            key={editing.id}
            initial={{
              kind: editing.kind,
              text: editing.text,
              details: editing.details ?? "",
              date: editing.date,
            }}
            today={today}
            submitLabel="Save"
            inSheet
            onSubmit={(v) => {
              const log = editing;
              setEditing(null);
              // Shows at once; rolls back with a toast if it fails.
              update.mutate({ log, patch: draftOf(v) });
              return Promise.resolve();
            }}
          />
        )}
      </ResponsiveDialog>
    </Section>
  );
}

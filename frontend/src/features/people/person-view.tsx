"use client";

import {
  ArrowLeft,
  Briefcase,
  Cake,
  Calendar,
  Camera,
  ChevronDown,
  ImageOff,
  Link2,
  Mail,
  MessageCircle,
  MoreVertical,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/avatar";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { InlineText } from "@/components/inline-text";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { Page } from "@/components/shell/page-header";
import { SearchButton } from "@/components/shell/search-button";
import { SpaceDot } from "@/components/space";
import { EmptyState, SkeletonCard } from "@/components/states";
import { TaskCard } from "@/components/task-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { InstagramIcon } from "@/components/brand-icons";
import { DateField } from "@/components/date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EventDialog } from "@/features/events/event-dialog";
import { useMeta, useToday } from "@/features/meta/api";
import { useSpaceMap } from "@/features/spaces/api";
import { eventTimeRange } from "@/features/today/logic";
import {
  ApiError,
  type ContactLog,
  type EventItem,
  type LogKind,
  type Person,
  type PersonNote,
} from "@/lib/api";
import { addDays, formatAgo, formatShortDate, localDate } from "@/lib/dates";
import { useOpenPanel } from "@/lib/panel";
import { useForgetIfMissing, useRememberRecent } from "@/lib/recent";
import { useSingleFlight } from "@/lib/single-flight";
import { cn } from "@/lib/utils";

import {
  useAddLog,
  useAddNote,
  useDeleteLog,
  useDeleteNote,
  useDeletePerson,
  useDeletePhoto,
  useReplace,
  useUpdateLog,
  useUpdateNote,
  useUpdatePerson,
  usePeople,
  usePerson,
  useUploadPhoto,
  type LogDraft,
} from "./api";
import {
  CONTACT_META,
  LOG_META,
  logMeta,
  type IconType,
} from "./contact-kinds";
import {
  BirthdayFields,
  birthdayDraftOf,
  birthdayFromDraft,
  ContactsEditor,
  CustomFieldsEditor,
  FamilyEditor,
  jobDraftOf,
  JobsEditor,
  jobsFromDrafts,
  SpacesToggle,
  TAG_KINDS,
  TagRow,
  type BirthdayDraft,
  type JobDraft,
} from "./editors";
import {
  birthdayLabel,
  contactLinks,
  jobYears,
  profileHref,
  profileText,
  relationLabel,
  contactsInOrder,
  workLine,
  type ContactDraft,
} from "./logic";

const PHOTO_MAX = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

// --- Layout pieces -----------------------------------------------------------------

function Section({
  title,
  meta,
  onEdit,
  editLabel,
  children,
}: {
  title: string;
  /** Small text next to the title (e.g. "Last contact 2 d ago"). */
  meta?: React.ReactNode;
  onEdit?: () => void;
  editLabel?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="rounded-card border border-subtle bg-surface p-4 shadow-card"
    >
      <div
        className={cn(
          "mb-3 flex items-center gap-2",
          // Only a row with an edit button needs the 48dp height.
          onEdit && "min-h-12 lg:min-h-0",
        )}
      >
        <h2 id={id} className="text-section font-semibold">
          {title}
        </h2>
        {meta && (
          <span className="mr-auto text-meta text-muted-text">{meta}</span>
        )}
        <span className="flex-1" aria-hidden />
        {onEdit && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={editLabel ?? `Edit ${title.toLowerCase()}`}
            onClick={onEdit}
            className="-my-2 -mr-2 text-muted-text"
          >
            <Pencil />
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

const muted = "text-meta text-muted-text";

function QuickAction({
  href,
  label,
  icon: Icon,
}: {
  href: string | null;
  label: string;
  icon: IconType;
}) {
  if (!href) return null;
  return (
    // Phone: icon over label, so four fit in a row; a pill from sm up.
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className="flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl bg-primary-soft px-2 text-micro font-semibold text-primary-soft-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:h-12 sm:flex-none sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:text-meta lg:h-10"
    >
      <Icon className="size-5 shrink-0 sm:size-4" aria-hidden />
      <span className="truncate">{label}</span>
    </a>
  );
}

/** One contact: its icon, how it reads, and a tap that calls, mails or opens it. */
function ContactRow({
  contact: c,
  several,
}: {
  contact: Person["contacts"][number];
  /** More than one of this kind: then the main one gets its star. */
  several: boolean;
}) {
  const meta = CONTACT_META[c.kind];
  const Icon = meta.icon;
  const href = profileHref(c.kind, c.value, c.value_e164);
  const social = c.kind !== "phone" && c.kind !== "email";
  return (
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className="-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Icon className="size-4 shrink-0 text-muted-text" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        <span className="sr-only">{meta.label}: </span>
        {profileText(c.kind, c.value)}
      </span>
      {(c.label || social) && (
        <span className={muted}>{c.label ?? meta.label}</span>
      )}
      {c.is_main && several && (
        <Star
          className="size-4 fill-current text-primary"
          role="img"
          aria-label="Main"
        />
      )}
    </a>
  );
}

// --- Header ------------------------------------------------------------------------

function PhotoButton({ person }: { person: Person }) {
  const upload = useUploadPhoto(person.id);
  const removePhoto = useDeletePhoto(person.id);
  const input = useRef<HTMLInputElement>(null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error("Use a JPEG, PNG or WebP photo");
      return;
    }
    if (file.size > PHOTO_MAX) {
      toast.error("The photo is over 5 MB");
      return;
    }
    upload
      .mutateAsync(file)
      .then(() => toast.success("Photo updated"))
      .catch(() => {}); // the error toast says why
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={person.photo_url ? "Change photo" : "Add a photo"}
            className="relative shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <Avatar
              name={person.full_name}
              photoUrl={person.photo_url}
              size="xl"
              decorative
              className={cn(upload.isPending && "opacity-50")}
            />
            <span className="absolute right-0 bottom-0 grid size-8 place-items-center rounded-full border-2 border-bg bg-surface text-muted-text shadow-card">
              <Camera className="size-4" aria-hidden />
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            onSelect={() => input.current?.click()}
          >
            <Camera /> {person.photo_url ? "Change photo" : "Add a photo"}
          </DropdownMenuItem>
          {person.photo_url && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              onSelect={() =>
                removePhoto
                  .mutateAsync()
                  .then(() => toast.success("Photo removed"))
                  .catch(() => {})
              }
            >
              <ImageOff /> Remove photo
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function Header({
  person,
  today,
  onEditAbout,
  onDelete,
}: {
  person: Person;
  today: string | undefined;
  onEditAbout: () => void;
  onDelete: () => void;
}) {
  const update = useUpdatePerson(person.id);
  const spaces = useSpaceMap();
  const job = person.work;
  const main = {
    main_instagram: person.main_instagram,
    main_phone: (() => {
      const c =
        person.contacts.find((c) => c.kind === "phone" && c.is_main) ??
        person.contacts.find((c) => c.kind === "phone");
      return c ? { value: c.value, e164: c.value_e164 } : null;
    })(),
    main_email:
      (
        person.contacts.find((c) => c.kind === "email" && c.is_main) ??
        person.contacts.find((c) => c.kind === "email")
      )?.value ?? null,
  };
  const links = contactLinks(main);
  return (
    <header className="mb-5 flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <Button variant="ghost" asChild className="-ml-3 text-muted-text">
          <Link href="/people">
            <ArrowLeft /> People
          </Link>
        </Button>
        <span className="ml-auto" />
        <SearchButton />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`More for ${person.full_name}`}
            >
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              onSelect={onEditAbout}
            >
              <Cake /> Birthday and spaces
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              className="min-h-12 lg:min-h-8"
              onSelect={onDelete}
            >
              <Trash2 /> Delete person
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex items-center gap-4">
        <PhotoButton person={person} />
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold tracking-tight lg:text-title-lg">
            <InlineText
              value={person.full_name}
              label="Full name"
              maxLength={120}
              onSave={(full_name) => update.mutate({ full_name })}
            />
          </h1>
          <InlineText
            value={person.nickname ?? ""}
            label="Nickname"
            placeholder="Add a nickname"
            maxLength={60}
            allowEmpty
            className={muted}
            onSave={(v) => update.mutate({ nickname: v || null })}
          />
          {job && (
            <p className="mt-0.5 flex items-center gap-1.5 text-meta text-text">
              <Briefcase
                className="size-3.5 shrink-0 text-muted-text"
                aria-hidden
              />
              <span className="min-w-0 truncate">{workLine(job)}</span>
            </p>
          )}
          <button
            type="button"
            onClick={onEditAbout}
            className="-mx-1.5 mt-1 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1.5 text-left text-meta text-muted-text hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-0"
          >
            {/* The name starts with the visible text, so voice control
                ("tap in 3 days") and screen readers agree. */}
            <span className="sr-only">Edit birthday and spaces: </span>
            <span className="flex items-center gap-1.5">
              <Cake className="size-3.5 text-primary" aria-hidden />
              {person.birthday && today
                ? birthdayLabel(person.birthday, today)
                : "Add birthday"}
            </span>
            <span className="flex items-center gap-1.5">
              {person.space_ids.length === 0
                ? "Personal"
                : person.space_ids.map((id) => (
                    <span key={id} className="flex items-center gap-1">
                      <SpaceDot color={spaces.get(id)?.color} />
                      {spaces.get(id)?.name}
                    </span>
                  ))}
            </span>
          </button>
        </div>
      </div>
      {(links.call || links.email || links.instagram) && (
        <div className="flex gap-2">
          <QuickAction href={links.call} label="Call" icon={Phone} />
          <QuickAction
            href={links.whatsapp}
            label="WhatsApp"
            icon={MessageCircle}
          />
          <QuickAction href={links.email} label="Email" icon={Mail} />
          <QuickAction
            href={links.instagram}
            label="Instagram"
            icon={InstagramIcon}
          />
        </div>
      )}
    </header>
  );
}

// --- Contact log (decision 36) -------------------------------------------------------

/** Call / Meeting / Message / Other, as one row of chips (a radio group). */
function KindChips({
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

type LogFormValue = {
  kind: LogKind;
  text: string;
  details: string;
  date: string | null;
};

/**
 * How, when, a one-line summary and the details of what was said. Used to log
 * a new contact and to edit one. No date means the server's today.
 */
function LogForm({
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

const draftOf = (v: LogFormValue): LogDraft => ({
  kind: v.kind,
  text: v.text.trim(),
  details: v.details.trim() || null,
  ...(v.date ? { date: v.date } : {}),
});

/** Long details fold after a few lines, with Show more. */
function Details({ text }: { text: string }) {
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

function LogEntry({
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

const EMPTY_LOG: LogFormValue = {
  kind: "call",
  text: "",
  details: "",
  date: null,
};

function ContactLogSection({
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

// --- Notes (decision 35) ---------------------------------------------------------------

function NoteCard({
  personId,
  note,
  today,
}: {
  personId: string;
  note: PersonNote;
  today: string | undefined;
}) {
  const update = useUpdateNote(personId);
  const remove = useDeleteNote(personId);
  const tz = useMeta().data?.timezone;
  const day =
    tz && today ? formatShortDate(localDate(note.created_at, tz), today) : null;
  return (
    <li
      className={cn(
        "flex gap-1 rounded-lg py-2 pr-1 pl-3",
        note.pinned
          ? "bg-primary-soft text-primary-soft-fg"
          : "bg-surface-sunken dark:bg-surface-raised",
      )}
    >
      <div className="min-w-0 flex-1 py-1">
        <InlineText
          value={note.text}
          label="Note"
          multiline
          maxLength={10000}
          onSave={(text) => update.mutate({ note, patch: { text } })}
          className="w-full text-body break-words whitespace-pre-line"
        />
        {day && (
          <p
            className={cn(
              "mt-1 flex items-center gap-1 text-meta",
              note.pinned ? "opacity-80" : "text-muted-text",
            )}
          >
            {note.pinned && <Pin className="size-3" aria-hidden />}
            {note.pinned ? "Pinned · " : ""}
            {day}
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-pressed={note.pinned}
        aria-label={note.pinned ? "Unpin note" : "Pin note"}
        className={cn(
          "shrink-0",
          note.pinned ? "text-primary-soft-fg" : "text-muted-text",
        )}
        onClick={() => update.mutate({ note, patch: { pinned: !note.pinned } })}
      >
        {note.pinned ? <PinOff /> : <Pin />}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Delete note"
        className={cn(
          "shrink-0",
          note.pinned ? "text-primary-soft-fg" : "text-muted-text",
        )}
        onClick={() => {
          const toastId = `note-deleted-${note.id}`;
          const undo = remove(note, () => toast.dismiss(toastId));
          toast("Note deleted", {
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
        <Trash2 />
      </Button>
    </li>
  );
}

function NotesSection({
  person,
  today,
}: {
  person: Person;
  today: string | undefined;
}) {
  const add = useAddNote(person.id);
  const [text, setText] = useState("");
  // One line until you start writing, so the notes themselves come first.
  const [open, setOpen] = useState(false);
  const save = () => {
    const value = text.trim();
    if (!value || add.isPending) return;
    setText("");
    setOpen(false);
    add.mutateAsync({ text: value }).catch(() => {
      setText((t) => t || value);
      setOpen(true);
    });
  };
  return (
    <Section
      title="Notes"
      meta={person.notes.length > 1 ? `${person.notes.length}` : undefined}
    >
      <form
        className="mb-3 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setText("");
            setOpen(false);
          }
        }}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setOpen(true)}
          rows={open ? 3 : 1}
          maxLength={10000}
          placeholder={open ? "Anything worth remembering" : "Add a note…"}
          aria-label="New note"
          className={cn(
            "text-text",
            open ? "resize-y" : "min-h-12 resize-none lg:min-h-9",
          )}
        />
        {open && (
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="text-muted-text"
              onClick={() => {
                setText("");
                setOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="max-lg:flex-1"
              disabled={!text.trim() || add.isPending}
            >
              Add note
            </Button>
          </div>
        )}
      </form>
      {person.notes.length === 0 ? (
        <p className={muted}>
          No notes yet. Pin the important ones to the top.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {person.notes.map((note) => (
            <NoteCard
              key={note.id}
              personId={person.id}
              note={note}
              today={today}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

// --- Family and friends (decision 32), work (decision 34) ---------------------------

function FamilySection({
  person,
  onEdit,
}: {
  person: Person;
  onEdit: () => void;
}) {
  const row = "-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2";
  return (
    <Section
      title="Family and friends"
      editLabel="Edit family and friends"
      onEdit={onEdit}
    >
      {person.family.length === 0 && person.linked_from.length === 0 ? (
        <p className={muted}>Parents, cousins, close friends…</p>
      ) : (
        <ul className="flex flex-col">
          {person.family.map((f, i) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{f.name}</span>
                    {f.person_id && (
                      <Link2
                        className="size-3.5 shrink-0 text-primary"
                        role="img"
                        aria-label="In your book"
                      />
                    )}
                  </span>
                  {f.note && (
                    <span className={cn(muted, "block truncate")}>
                      {f.note}
                    </span>
                  )}
                </span>
                <span className="shrink-0 rounded-full bg-surface-sunken px-2.5 py-0.5 text-micro font-medium text-muted-text dark:bg-surface-raised">
                  {relationLabel(f.relation)}
                </span>
              </>
            );
            return (
              <li key={i}>
                {f.person_id ? (
                  <Link
                    href={`/people/${f.person_id}`}
                    className={cn(
                      row,
                      "hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    )}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={row}>{body}</div>
                )}
              </li>
            );
          })}
          {/* Others who list this person ("Best friend of Rania"), read-only
              here: edit them from that person's profile. */}
          {person.linked_from.map((b) => (
            <li key={`from-${b.person_id}-${b.relation}`}>
              <Link
                href={`/people/${b.person_id}`}
                className={cn(
                  row,
                  "hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                )}
              >
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-muted-text">
                    {relationLabel(b.relation)} of{" "}
                  </span>
                  <span className="font-medium">{b.full_name}</span>
                </span>
                <Link2
                  className="size-3.5 shrink-0 text-primary"
                  role="img"
                  aria-label="In your book"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function WorkSection({
  person,
  onEdit,
}: {
  person: Person;
  onEdit: () => void;
}) {
  return (
    <Section title="Work" onEdit={onEdit}>
      {person.jobs.length === 0 ? (
        <p className={muted}>Where they work or worked, and as what.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {person.jobs.map((j, i) => {
            const years = jobYears(j);
            return (
              <li key={i} className="flex gap-3">
                <span
                  className={cn(
                    "mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg",
                    j.is_current
                      ? "bg-primary-soft text-primary-soft-fg"
                      : "bg-surface-sunken text-muted-text dark:bg-surface-raised",
                  )}
                  aria-hidden
                >
                  <Briefcase className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">
                    {j.role ?? j.company}
                  </p>
                  <p className={cn(muted, "break-words")}>
                    {[j.role ? j.company : null, years]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

// --- Edit sheets -------------------------------------------------------------------

type Editing = "about" | "contacts" | "family" | "jobs" | "fields" | null;

const sheetActions =
  "sticky bottom-0 flex bg-surface pt-2 max-lg:-bottom-4 max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:border-subtle max-lg:px-4 max-lg:pb-4";

function SaveBar({ disabled }: { disabled?: boolean }) {
  return (
    <div className={sheetActions}>
      <Button type="submit" size="lg" className="flex-1" disabled={disabled}>
        Save
      </Button>
    </div>
  );
}

function AboutForm({
  person,
  onDone,
}: {
  person: Person;
  /** changed: false when Save had nothing to save. */
  onDone: (changed?: boolean) => void;
}) {
  const update = useUpdatePerson(person.id);
  const spaces = useReplace(person.id, "spaces");
  const [birthday, setBirthday] = useState<BirthdayDraft>(
    birthdayDraftOf(person.birthday),
  );
  const [spaceIds, setSpaceIds] = useState(person.space_ids);
  const bday = birthdayFromDraft(birthday);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bday.ok) return;
        const old = birthdayFromDraft(birthdayDraftOf(person.birthday));
        const writes: Promise<unknown>[] = [];
        if (JSON.stringify(old.ok && old.value) !== JSON.stringify(bday.value))
          writes.push(update.mutateAsync({ birthday: bday.value }));
        if ([...spaceIds].sort().join() !== [...person.space_ids].sort().join())
          writes.push(spaces.mutateAsync(spaceIds));
        Promise.all(writes)
          .then(() => onDone(writes.length > 0))
          .catch(() => {}); // stay open; the error toast says why
      }}
    >
      <BirthdayFields value={birthday} onChange={setBirthday} />
      {!bday.ok && (
        <p role="alert" className="-mt-2 text-meta text-danger-soft-fg">
          {bday.error}
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-meta font-medium text-muted-text">
          Spaces <span className="font-normal">(none = Personal)</span>
        </span>
        <SpacesToggle value={spaceIds} onChange={setSpaceIds} />
      </div>
      <SaveBar disabled={!bday.ok || update.isPending || spaces.isPending} />
    </form>
  );
}

function ListForm<T>({
  initial,
  save,
  clean,
  onDone,
  children,
}: {
  initial: T[];
  save: (items: T[]) => Promise<unknown>;
  /** Drop empty rows before saving. */
  clean: (items: T[]) => T[];
  onDone: () => void;
  children: (value: T[], set: (v: T[]) => void) => React.ReactNode;
}) {
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setPending(true);
        save(clean(value))
          .then(() => onDone())
          .catch(() => {})
          .finally(() => setPending(false));
      }}
    >
      {children(value, setValue)}
      <SaveBar disabled={pending} />
    </form>
  );
}

function JobsForm({
  initial,
  save,
  onDone,
}: {
  initial: JobDraft[];
  save: (jobs: Person["jobs"]) => Promise<unknown>;
  onDone: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const parsed = jobsFromDrafts(value);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.ok) return;
        setPending(true);
        save(parsed.value)
          .then(() => onDone())
          .catch(() => {})
          .finally(() => setPending(false));
      }}
    >
      <JobsEditor value={value} onChange={setValue} />
      {!parsed.ok && (
        <p role="alert" className="-mt-2 text-meta text-danger-soft-fg">
          {parsed.error}
        </p>
      )}
      <SaveBar disabled={pending || !parsed.ok} />
    </form>
  );
}

function EditSheet({
  person,
  editing,
  onClose,
}: {
  person: Person;
  editing: Editing;
  onClose: () => void;
}) {
  const contacts = useReplace(person.id, "contacts");
  const family = useReplace(person.id, "family");
  const jobs = useReplace(person.id, "jobs");
  const book = usePeople().data ?? [];
  const fields = useReplace(person.id, "custom-fields");
  const titles = {
    about: "Birthday and spaces",
    contacts: "Contacts",
    family: "Family and friends",
    jobs: "Work",
    fields: "More info",
  };
  // A sheet that closes on its own needs a word that the save went through.
  const saved = (changed = true) => {
    if (editing && changed) toast.success(`${titles[editing]} saved`);
    onClose();
  };
  return (
    <ResponsiveDialog
      open={editing !== null}
      onOpenChange={(open) => !open && onClose()}
      title={editing ? titles[editing] : ""}
    >
      {editing === "about" && <AboutForm person={person} onDone={saved} />}
      {editing === "contacts" && (
        <ListForm<ContactDraft>
          // Same order as the Contacts section (phones first).
          initial={contactsInOrder(person.contacts).map((c) => ({
            kind: c.kind,
            label: c.label,
            value: c.value,
            is_main: c.is_main,
          }))}
          clean={(items) =>
            items
              .filter((c) => c.value.trim())
              .map((c) => ({ ...c, value: c.value.trim() }))
          }
          save={(items) => contacts.mutateAsync(items)}
          onDone={saved}
        >
          {(value, set) => <ContactsEditor value={value} onChange={set} />}
        </ListForm>
      )}
      {editing === "family" && (
        <ListForm
          initial={person.family}
          clean={(items) =>
            items
              .filter((f) => f.name.trim())
              .map((f) => ({
                ...f,
                // Linked: their name as the book spells it.
                name:
                  book.find((p) => p.id === f.person_id)?.full_name ??
                  f.name.trim(),
                note: f.note?.trim() || null,
              }))
          }
          save={(items) => family.mutateAsync(items)}
          onDone={saved}
        >
          {(value, set) => (
            <FamilyEditor value={value} onChange={set} selfId={person.id} />
          )}
        </ListForm>
      )}
      {editing === "jobs" && (
        <JobsForm
          initial={person.jobs.map(jobDraftOf)}
          save={(items) => jobs.mutateAsync(items)}
          onDone={saved}
        />
      )}
      {editing === "fields" && (
        <ListForm
          initial={person.custom_fields}
          clean={(items) =>
            items
              .filter((f) => f.label.trim() && f.value.trim())
              .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
          }
          save={(items) => fields.mutateAsync(items)}
          onDone={saved}
        >
          {(value, set) => <CustomFieldsEditor value={value} onChange={set} />}
        </ListForm>
      )}
    </ResponsiveDialog>
  );
}

function TagsSection({ person }: { person: Person }) {
  const tags = useReplace(person.id, "tags");
  return (
    <Section title="Likes and hobbies">
      <div className="flex flex-col gap-4">
        {TAG_KINDS.map((k) => (
          <TagRow
            key={k.kind}
            kind={k.kind}
            tags={person.tags}
            onChange={(next) => tags.mutate(next)}
          />
        ))}
      </div>
    </Section>
  );
}

// --- Linked work -------------------------------------------------------------------

function LinkedWork({
  person,
  today,
}: {
  person: Person;
  today: string | undefined;
}) {
  const openPanel = useOpenPanel();
  const spaces = useSpaceMap();
  const [event, setEvent] = useState<EventItem | null>(null);
  if (person.tasks.length === 0 && person.events.length === 0) return null;
  return (
    <>
      {person.tasks.length > 0 && (
        <Section title="Tasks">
          <ul className="flex flex-col gap-2">
            {person.tasks.map((task) => (
              <li key={task.id}>
                <TaskCard
                  task={task}
                  today={today}
                  onOpen={() => openPanel("task", task.id)}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {person.events.length > 0 && (
        <Section title="Events">
          <ul className="flex flex-col gap-1">
            {person.events.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setEvent(e)}
                  className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 text-left hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Calendar
                    className="size-4 shrink-0 text-muted-text"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {e.title}
                    </span>
                    <span className={cn("block truncate", muted)}>
                      {today ? formatShortDate(e.date, today) : e.date} ·{" "}
                      {eventTimeRange(e.start_time, e.end_time)}
                      {e.space_id && spaces.get(e.space_id)
                        ? ` · ${spaces.get(e.space_id)!.name}`
                        : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <EventDialog
        open={event !== null}
        onOpenChange={(open) => !open && setEvent(null)}
        event={event}
        date={event?.date ?? today ?? ""}
      />
    </>
  );
}

// --- Page --------------------------------------------------------------------------

export function PersonSkeleton() {
  return (
    <Page className="max-w-3xl">
      <div className="mb-5 flex items-center gap-4 pt-14">
        <Skeleton className="size-24 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <SkeletonCard lines={3} />
        <SkeletonCard lines={2} />
      </div>
    </Page>
  );
}

export function PersonView({ id }: { id: string }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const query = usePerson(id, !deleting);
  const today = useToday();
  const [editing, setEditing] = useState<Editing>(null);
  const [confirming, setConfirming] = useState(false);
  const remove = useDeletePerson(id);
  const person = query.data;
  useForgetIfMissing(
    "person",
    id,
    query.error instanceof ApiError && query.error.status === 404,
  );
  useRememberRecent(
    person
      ? {
          type: "person",
          id,
          title: person.full_name,
          href: `/people/${id}`,
        }
      : null,
  );

  if (query.isPending) return <PersonSkeleton />;
  if (!person) {
    return (
      <Page className="max-w-3xl">
        <EmptyState
          icon={Users}
          title={
            query.error instanceof ApiError && query.error.status === 404
              ? "This person isn’t in your book"
              : "This person didn’t load"
          }
          hint={query.error?.message}
          action={
            <Button variant="outline" asChild>
              <Link href="/people">Back to People</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  return (
    <Page className="max-w-3xl">
      <Header
        person={person}
        today={today}
        onEditAbout={() => setEditing("about")}
        onDelete={() => setConfirming(true)}
      />
      {/*
        Desktop: two columns. Phone: one list in reading order (the columns
        dissolve with `contents` and each section takes its `order`): contacts,
        work, family, notes, contact log, then tags and more info.
        min-w-0: a wide child (a long word, the chips) never widens the page.
      */}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
          <div className="min-w-0 max-lg:order-1">
            <Section title="Contacts" onEdit={() => setEditing("contacts")}>
              {person.contacts.length === 0 ? (
                <p className={muted}>No phone or email yet.</p>
              ) : (
                <ul className="flex flex-col">
                  {contactsInOrder(person.contacts).map((c, i) => (
                    <li key={i}>
                      <ContactRow
                        contact={c}
                        several={
                          person.contacts.filter((o) => o.kind === c.kind)
                            .length > 1
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
          <div className="min-w-0 max-lg:order-2">
            <WorkSection person={person} onEdit={() => setEditing("jobs")} />
          </div>
          <div className="min-w-0 max-lg:order-6">
            <TagsSection person={person} />
          </div>
          <div className="min-w-0 max-lg:order-4">
            <NotesSection person={person} today={today} />
          </div>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
          <div className="min-w-0 max-lg:order-3">
            <FamilySection
              person={person}
              onEdit={() => setEditing("family")}
            />
          </div>
          <div className="min-w-0 max-lg:order-7">
            <Section
              title="More info"
              editLabel="Edit custom fields"
              onEdit={() => setEditing("fields")}
            >
              {person.custom_fields.length === 0 ? (
                <p className={muted}>
                  Anything else: study year, city, languages…
                </p>
              ) : (
                <dl className="flex flex-col gap-2">
                  {person.custom_fields.map((f, i) => (
                    <div key={i} className="flex flex-col">
                      <dt className={muted}>{f.label}</dt>
                      <dd className="break-words">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Section>
          </div>
          <div className="min-w-0 max-lg:order-5">
            <ContactLogSection person={person} today={today} />
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-3">
        <LinkedWork person={person} today={today} />
      </div>

      <EditSheet
        person={person}
        editing={editing}
        onClose={() => setEditing(null)}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${person.full_name}?`}
        description="Their tasks and events stay and only lose the link. A task waiting on them keeps the name as text. This can’t be undone."
        pending={remove.isPending}
        onConfirm={() => {
          setDeleting(true);
          remove
            .mutateAsync()
            .then(() => {
              setConfirming(false);
              toast.success(`${person.full_name} deleted`);
              router.replace("/people");
            })
            .catch(() => {
              setDeleting(false);
              setConfirming(false);
            });
        }}
      />
    </Page>
  );
}

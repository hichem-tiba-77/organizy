"use client";

import {
  ArrowLeft,
  Cake,
  Calendar,
  Camera,
  ImageOff,
  Mail,
  MessageCircle,
  MoreVertical,
  Pencil,
  Phone,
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
import { Textarea } from "@/components/ui/textarea";
import { EventDialog } from "@/features/events/event-dialog";
import { useToday } from "@/features/meta/api";
import { useSpaceMap } from "@/features/spaces/api";
import { eventTimeRange } from "@/features/today/logic";
import {
  ApiError,
  type ContactLog,
  type EventItem,
  type Person,
} from "@/lib/api";
import { formatAgo, formatShortDate } from "@/lib/dates";
import { useOpenPanel } from "@/lib/panel";
import { useForgetIfMissing, useRememberRecent } from "@/lib/recent";
import { cn } from "@/lib/utils";

import {
  useAddLog,
  useDeleteLog,
  useDeletePerson,
  useDeletePhoto,
  useReplace,
  useUpdateLog,
  useUpdatePerson,
  usePerson,
  useUploadPhoto,
} from "./api";
import {
  BirthdayFields,
  birthdayDraftOf,
  birthdayFromDraft,
  ContactsEditor,
  CustomFieldsEditor,
  FamilyEditor,
  SpacesToggle,
  TAG_KINDS,
  TagRow,
  type BirthdayDraft,
} from "./editors";
import {
  birthdayLabel,
  contactLinks,
  telHref,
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
  icon: typeof Phone;
}) {
  if (!href) return null;
  return (
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary-soft px-4 text-meta font-semibold text-primary-soft-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-none lg:h-10"
    >
      <Icon className="size-4" aria-hidden /> {label}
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
  const main = {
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
          <button
            type="button"
            onClick={onEditAbout}
            className="-mx-1.5 mt-1 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1.5 text-left text-meta text-muted-text hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-0"
            aria-label="Edit birthday and spaces"
          >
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
      {(links.call || links.email) && (
        <div className="flex gap-2">
          <QuickAction href={links.call} label="Call" icon={Phone} />
          <QuickAction
            href={links.whatsapp}
            label="WhatsApp"
            icon={MessageCircle}
          />
          <QuickAction href={links.email} label="Email" icon={Mail} />
        </div>
      )}
    </header>
  );
}

// --- Contact log -------------------------------------------------------------------

function LogEntry({
  personId,
  log,
  today,
}: {
  personId: string;
  log: ContactLog;
  today: string | undefined;
}) {
  const update = useUpdateLog(personId);
  const remove = useDeleteLog(personId);
  const day = today ? formatShortDate(log.date, today) : log.date;
  return (
    <li className="relative flex gap-3 pl-4 before:absolute before:top-1.5 before:-left-[4.5px] before:size-2 before:rounded-full before:bg-primary">
      <div className="min-w-0 flex-1">
        <p className={cn(muted, "tabular-nums")}>{day}</p>
        <InlineText
          value={log.text}
          label="Note"
          multiline
          maxLength={2000}
          onSave={(text) => update.mutate({ log, patch: { text } })}
          className="text-body"
        />
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Delete note from ${day}`}
        className="shrink-0 text-muted-text"
        onClick={() => {
          const toastId = `log-deleted-${log.id}`;
          const undo = remove(log, () => toast.dismiss(toastId));
          toast.success("Note deleted", {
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

function ContactLogSection({
  person,
  today,
}: {
  person: Person;
  today: string | undefined;
}) {
  const add = useAddLog(person.id);
  const [text, setText] = useState("");
  const save = () => {
    const value = text.trim();
    if (!value) return;
    setText("");
    // No date: the server logs it on its today.
    add.mutateAsync({ text: value }).catch(() => setText((t) => t || value));
  };
  return (
    <Section
      title="Contact log"
      meta={
        person.last_contacted && today
          ? `Last ${formatAgo(person.last_contacted, today)}`
          : undefined
      }
    >
      <form
        className="mb-4 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              save();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder="What did you talk about?"
          aria-label="New note"
          className="resize-none text-text"
        />
        <Button
          type="submit"
          variant="outline"
          className="self-end max-lg:self-stretch"
          disabled={!text.trim() || add.isPending}
        >
          Log it
        </Button>
      </form>
      {person.contact_logs.length === 0 ? (
        <p className={muted}>No notes yet. Log calls and meetings here.</p>
      ) : (
        <ol className="flex flex-col gap-3 border-l border-subtle">
          {person.contact_logs.map((log) => (
            <LogEntry
              key={log.id}
              personId={person.id}
              log={log}
              today={today}
            />
          ))}
        </ol>
      )}
    </Section>
  );
}

// --- Edit sheets -------------------------------------------------------------------

type Editing = "about" | "contacts" | "family" | "fields" | null;

const sheetActions =
  "sticky bottom-0 flex bg-surface pt-2 max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:border-subtle max-lg:px-4 max-lg:pb-[max(1rem,env(safe-area-inset-bottom))]";

function SaveBar({ disabled }: { disabled?: boolean }) {
  return (
    <div className={sheetActions}>
      <Button type="submit" size="lg" className="flex-1" disabled={disabled}>
        Save
      </Button>
    </div>
  );
}

function AboutForm({ person, onDone }: { person: Person; onDone: () => void }) {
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
          .then(onDone)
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
          .then(onDone)
          .catch(() => {})
          .finally(() => setPending(false));
      }}
    >
      {children(value, setValue)}
      <SaveBar disabled={pending} />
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
  const fields = useReplace(person.id, "custom-fields");
  const titles = {
    about: "Birthday and spaces",
    contacts: "Contacts",
    family: "Family",
    fields: "More info",
  };
  return (
    <ResponsiveDialog
      open={editing !== null}
      onOpenChange={(open) => !open && onClose()}
      title={editing ? titles[editing] : ""}
    >
      {editing === "about" && <AboutForm person={person} onDone={onClose} />}
      {editing === "contacts" && (
        <ListForm<ContactDraft>
          initial={person.contacts.map((c) => ({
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
          onDone={onClose}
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
              .map((f) => ({ ...f, name: f.name.trim() }))
          }
          save={(items) => family.mutateAsync(items)}
          onDone={onClose}
        >
          {(value, set) => <FamilyEditor value={value} onChange={set} />}
        </ListForm>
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
          onDone={onClose}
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
  const update = useUpdatePerson(id);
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
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-3">
          <Section title="Contacts" onEdit={() => setEditing("contacts")}>
            {person.contacts.length === 0 ? (
              <p className={muted}>No phone or email yet.</p>
            ) : (
              <ul className="flex flex-col">
                {person.contacts.map((c, i) => (
                  <li key={i}>
                    <a
                      href={
                        c.kind === "email"
                          ? `mailto:${c.value}`
                          : telHref(c.value, c.value_e164)
                      }
                      className="-mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {c.kind === "email" ? (
                        <Mail className="size-4 text-muted-text" aria-hidden />
                      ) : (
                        <Phone className="size-4 text-muted-text" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1 truncate">{c.value}</span>
                      {c.label && <span className={muted}>{c.label}</span>}
                      {c.is_main && (
                        <Star
                          className="size-4 fill-current text-primary"
                          role="img"
                          aria-label="Main"
                        />
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <TagsSection person={person} />
          <Section title="Notes">
            <InlineText
              value={person.notes ?? ""}
              label="Notes"
              placeholder="Anything worth remembering"
              multiline
              allowEmpty
              maxLength={5000}
              onSave={(v) => update.mutate({ notes: v || null })}
              className="w-full text-body"
            />
          </Section>
        </div>
        <div className="flex flex-col gap-3">
          <Section title="Family" onEdit={() => setEditing("family")}>
            {person.family.length === 0 ? (
              <p className={muted}>No family members yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {person.family.map((f, i) => (
                  <li key={i} className="flex items-baseline gap-2">
                    <span className="font-medium">{f.name}</span>
                    <span className={cn(muted, "capitalize")}>
                      {f.relation}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section
            title="More info"
            editLabel="Edit custom fields"
            onEdit={() => setEditing("fields")}
          >
            {person.custom_fields.length === 0 ? (
              <p className={muted}>Add anything else: study year, Instagram…</p>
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
          <ContactLogSection person={person} today={today} />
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

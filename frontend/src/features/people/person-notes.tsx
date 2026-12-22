"use client";

import { Pin, PinOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { InlineText } from "@/components/inline-text";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useMeta } from "@/features/meta/api";
import { type Person, type PersonNote } from "@/lib/api";
import { formatShortDate, localDate } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { cn } from "@/lib/utils";
import { useAddNote, useDeleteNote, useUpdateNote } from "./api";

import { Section, muted } from "./person-parts";

// --- Notes (decision 35) ---------------------------------------------------------------

export function NoteCard({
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

export function NotesSection({
  person,
  today,
}: {
  person: Person;
  today: string | undefined;
}) {
  const add = useAddNote(person.id);
  const [text, setText] = useDraft(`note:${person.id}`);
  // One line until you start writing, so the notes themselves come first.
  const [open, setOpen] = useState(!!text);
  const save = () => {
    const value = text.trim();
    if (!value || add.isPending) return;
    setText("");
    setOpen(false);
    add.mutateAsync({ text: value }).catch(() => {
      setText((now) => now || value);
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

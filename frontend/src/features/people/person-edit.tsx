"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { type Person } from "@/lib/api";
import { useReplace, useUpdatePerson, usePeople } from "./api";
import { ContactsEditor, FamilyEditor } from "./contact-editors";
import {
  BirthdayFields,
  birthdayDraftOf,
  birthdayFromDraft,
  SpacesToggle,
  type BirthdayDraft,
} from "./editors";
import {
  CustomFieldsEditor,
  jobDraftOf,
  JobsEditor,
  jobsFromDrafts,
  type JobDraft,
} from "./job-editors";
import { contactsInOrder, type ContactDraft } from "./logic";

// --- Edit sheets -------------------------------------------------------------------

export type Editing =
  "about" | "contacts" | "family" | "jobs" | "fields" | null;

export const sheetActions =
  "sticky bottom-0 flex bg-surface pt-2 max-lg:-bottom-4 max-lg:-mx-4 max-lg:-mb-4 max-lg:border-t max-lg:border-subtle max-lg:px-4 max-lg:pb-4";

export function SaveBar({ disabled }: { disabled?: boolean }) {
  return (
    <div className={sheetActions}>
      <Button type="submit" size="lg" className="flex-1" disabled={disabled}>
        Save
      </Button>
    </div>
  );
}

export function AboutForm({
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

export function ListForm<T>({
  initial,
  save,
  clean,
  problem,
  onDone,
  children,
}: {
  initial: T[];
  save: (items: T[]) => Promise<unknown>;
  /** Drop empty rows before saving. */
  clean: (items: T[]) => T[];
  /** A half-filled row: say so instead of dropping what was typed. */
  problem?: (items: T[]) => string | null;
  onDone: () => void;
  children: (value: T[], set: (v: T[]) => void) => React.ReactNode;
}) {
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const wrong = problem?.(value) ?? null;
        setError(wrong);
        if (wrong) return;
        setPending(true);
        save(clean(value))
          .then(() => onDone())
          .catch(() => {})
          .finally(() => setPending(false));
      }}
    >
      {children(value, (v) => {
        setValue(v);
        setError(null);
      })}
      {error && (
        <p role="alert" className="text-meta text-danger-soft-fg">
          {error}
        </p>
      )}
      <SaveBar disabled={pending} />
    </form>
  );
}

export function JobsForm({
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

export function EditSheet({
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
      guard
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
          problem={(items) =>
            items.some((c) => !c.value.trim() && c.label?.trim())
              ? "One contact has a label but no number or address."
              : null
          }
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
          problem={(items) =>
            items.some((f) => !f.name.trim() && f.note?.trim())
              ? "One person has a note but no name."
              : null
          }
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
          problem={(items) =>
            items.some((f) => !f.label.trim() !== !f.value.trim())
              ? "Each field needs a label and a value."
              : null
          }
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

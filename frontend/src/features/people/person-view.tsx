"use client";

import { CloudOff, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Page } from "@/components/shell/page-header";
import { EmptyState, SkeletonCard } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToday } from "@/features/meta/api";
import { ApiError } from "@/lib/api";
import { useOnline } from "@/lib/connection";
import { useForgetIfMissing, useRememberRecent } from "@/lib/recent";
import { useDeletePerson, usePerson } from "./api";
import { contactsInOrder } from "./logic";

import { ContactLogSection } from "./person-log";
import { ContactRow, Section, muted } from "./person-parts";
import { EditSheet, type Editing } from "./person-edit";
import {
  FamilySection,
  LinkedWork,
  TagsSection,
  WorkSection,
} from "./person-sections";
import { Header } from "./person-header";
import { NotesSection } from "./person-notes";

// --- Page --------------------------------------------------------------------------

export function PersonSkeleton() {
  return (
    <Page className="max-w-5xl">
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
  const online = useOnline();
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

  if (query.isPending && !online)
    return (
      <Page className="max-w-5xl">
        <EmptyState
          icon={CloudOff}
          title="Not on this phone yet"
          hint="This person loads when you’re back online."
          action={
            <Button variant="outline" asChild>
              <Link href="/people">Back to People</Link>
            </Button>
          }
        />
      </Page>
    );
  if (query.isPending) return <PersonSkeleton />;
  if (!person) {
    return (
      <Page className="max-w-5xl">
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
    <Page className="max-w-5xl">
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
        description="Their notes, contacts and call log go with them. Tasks and events stay and only lose the link. A task waiting on them keeps the name as text. This can’t be undone."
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

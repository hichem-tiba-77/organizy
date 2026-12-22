"use client";

import { Pencil, Star } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { type Person } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CONTACT_META, type IconType } from "./contact-kinds";
import { profileHref, profileText } from "./logic";

// --- Layout pieces -----------------------------------------------------------------

export function Section({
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
          "flex items-center gap-2",
          // Only a row with an edit button needs the 48dp height.
          onEdit ? "-mt-2 mb-1 min-h-12 lg:mt-0 lg:mb-3 lg:min-h-0" : "mb-3",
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
            className="-mr-2 text-muted-text lg:-my-2"
          >
            <Pencil />
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

export const muted = "text-meta text-muted-text";

export function QuickAction({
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
export function ContactRow({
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

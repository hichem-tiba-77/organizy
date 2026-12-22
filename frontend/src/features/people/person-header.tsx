"use client";

import {
  ArrowLeft,
  Briefcase,
  Cake,
  Camera,
  ImageOff,
  Mail,
  MessageCircle,
  MoreVertical,
  Phone,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { InlineText } from "@/components/inline-text";
import { SearchButton } from "@/components/shell/search-button";
import { SpaceDot } from "@/components/space";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InstagramIcon } from "@/components/brand-icons";
import { useSpaceMap } from "@/features/spaces/api";
import { useOnline } from "@/lib/connection";
import { type Person } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useDeletePhoto, useUpdatePerson, useUploadPhoto } from "./api";
import { birthdayLabel, contactLinks, workLine } from "./logic";

import { QuickAction, muted } from "./person-parts";

export const PHOTO_MAX = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

// --- Header ------------------------------------------------------------------------

export function PhotoButton({ person }: { person: Person }) {
  const upload = useUploadPhoto(person.id);
  const removePhoto = useDeletePhoto(person.id);
  const input = useRef<HTMLInputElement>(null);
  const online = useOnline();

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
        <DropdownMenuContent align="start" className="min-w-64">
          <DropdownMenuItem
            className="min-h-12 lg:min-h-8"
            disabled={!online}
            onSelect={() => input.current?.click()}
          >
            <Camera /> {person.photo_url ? "Change photo" : "Add a photo"}
            {!online && " (needs a connection)"}
          </DropdownMenuItem>
          {person.photo_url && (
            <DropdownMenuItem
              className="min-h-12 lg:min-h-8"
              disabled={!online}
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

export function Header({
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

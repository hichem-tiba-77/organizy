"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type ContactKind } from "./logic";

export const fieldLabel =
  "flex flex-col gap-1.5 text-meta font-medium text-muted-text";

/** Native select styled like Input (48dp on phone): reliable on Android. */
export function Select({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={cn(
        "h-12 rounded-lg border border-input bg-surface px-2 text-body text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
        className,
      )}
    />
  );
}

export function RemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      onClick={onClick}
      className="shrink-0 text-muted-text"
    >
      <Trash2 />
    </Button>
  );
}

/** Everything past the three most used kinds sits in "More". */
export const MORE_KINDS: ContactKind[] = [
  "linkedin",
  "facebook",
  "tiktok",
  "telegram",
  "website",
];

export const rowCard = "flex flex-col gap-2 rounded-lg bg-muted p-2";

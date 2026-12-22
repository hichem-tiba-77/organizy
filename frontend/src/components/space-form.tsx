"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { ResponsiveDialog } from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { CharsLeft } from "@/components/chars-left";
import { Input } from "@/components/ui/input";
import type { SpaceColor } from "@/lib/api";
import { SPACE_COLORS, spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

const EMOJIS = [
  "🚀",
  "🎓",
  "📚",
  "💼",
  "🏠",
  "💡",
  "🎯",
  "📸",
  "🧪",
  "💻",
  "🏃",
  "🎨",
  "🤝",
  "✈️",
  "💰",
  "❤️",
];

export type SpaceDraft = { name: string; color: SpaceColor; icon: string };

function SpaceFormBody({
  initial,
  submitLabel,
  pending,
  onSubmit,
}: {
  initial: SpaceDraft;
  submitLabel: string;
  pending?: boolean;
  onSubmit: (draft: SpaceDraft) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<SpaceDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.name.trim()) onSubmit({ ...draft, name: draft.name.trim() });
      }}
    >
      <div className="flex flex-col gap-2">
        <label
          htmlFor="space-name"
          className="text-meta font-medium text-muted-text"
        >
          Name
        </label>
        <Input
          id="space-name"
          autoFocus
          maxLength={60}
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="e.g. Horizon"
          aria-describedby="space-name-left"
        />
        <CharsLeft id="space-name-left" value={draft.name} max={60} />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-meta font-medium text-muted-text">
          Colour
        </legend>
        <div
          role="radiogroup"
          aria-label="Colour"
          className="grid grid-cols-5 gap-2"
        >
          {SPACE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={draft.color === color}
              aria-label={color}
              onClick={() => set({ color })}
              style={spaceStyle(color)}
              className="grid h-12 place-items-center rounded-lg bg-space text-primary-fg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
            >
              {draft.color === color && (
                <Check className="size-5" aria-hidden />
              )}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-meta font-medium text-muted-text">
          Icon
        </legend>
        <div
          role="radiogroup"
          aria-label="Icon"
          className="grid grid-cols-8 gap-1.5"
        >
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="radio"
              aria-checked={draft.icon === emoji}
              aria-label={emoji}
              onClick={() => set({ icon: emoji })}
              className={cn(
                "grid h-11 place-items-center rounded-lg text-xl transition-colors hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                draft.icon === emoji && "bg-primary-soft ring-2 ring-primary",
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
        <Input
          aria-label="Or type any emoji"
          placeholder="Or type any emoji"
          maxLength={8}
          value={EMOJIS.includes(draft.icon) ? "" : draft.icon}
          onChange={(e) => set({ icon: e.target.value.trim() || initial.icon })}
        />
      </fieldset>
      <Button type="submit" size="lg" disabled={!draft.name.trim() || pending}>
        {submitLabel}
      </Button>
    </form>
  );
}

/** Create or edit a space: name, colour (palette token) and emoji icon. */
export function SpaceFormDialog({
  open,
  onOpenChange,
  title,
  initial,
  submitLabel,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: SpaceDraft;
  submitLabel: string;
  pending?: boolean;
  onSubmit: (draft: SpaceDraft) => void;
}) {
  return (
    <ResponsiveDialog
      guard
      open={open}
      onOpenChange={onOpenChange}
      title={title}
    >
      {open && (
        <SpaceFormBody
          initial={initial ?? { name: "", color: "indigo", icon: "🚀" }}
          submitLabel={submitLabel}
          pending={pending}
          onSubmit={onSubmit}
        />
      )}
    </ResponsiveDialog>
  );
}

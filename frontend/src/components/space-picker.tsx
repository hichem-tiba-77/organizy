"use client";

import { cn } from "@/lib/utils";

import { SpaceIcon } from "@/components/space";
import { Skeleton } from "@/components/ui/skeleton";
import { useSpaces } from "@/features/spaces/api";
import { useHydrated } from "@/hooks/use-hydrated";
import { spaceStyle } from "@/lib/spaces";

/** Horizontal, swipeable row of space chips (one selected, or none if allowed). */
export function SpacePicker({
  value,
  onChange,
  allowNone = false,
  noneLabel = "No space",
  label = "Space",
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
  label?: string;
}) {
  const { data: spaces = [], isPending } = useSpaces();
  const hydrated = useHydrated();
  const chip = (selected: boolean) =>
    cn(
      "inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none lg:h-10",
      selected
        ? "border-space bg-space/15 text-text"
        : "border-subtle bg-surface text-muted-text hover:text-text",
    );
  if (isPending || !hydrated) {
    return (
      <div className="flex gap-2 py-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 w-28 rounded-full lg:h-10" />
        ))}
      </div>
    );
  }
  if (spaces.length === 0 && !allowNone) {
    return (
      <p className="text-meta text-muted-text">
        Create a space first: tasks live in spaces.
      </p>
    );
  }
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1"
    >
      {allowNone && (
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          onClick={() => onChange(null)}
          className={chip(value === null)}
          style={spaceStyle("slate")}
        >
          {noneLabel}
        </button>
      )}
      {spaces.map((s) => (
        <button
          key={s.id}
          type="button"
          role="radio"
          aria-checked={value === s.id}
          onClick={() => onChange(s.id)}
          className={chip(value === s.id)}
          style={spaceStyle(s.color)}
        >
          <span className="size-2 rounded-full bg-space" aria-hidden />
          {s.name}
          <SpaceIcon icon={s.icon} className="text-xs" />
        </button>
      ))}
    </div>
  );
}

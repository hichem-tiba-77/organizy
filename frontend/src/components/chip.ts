import { cn } from "@/lib/utils";

/**
 * The one look of a choice chip (filters, pickers): soft accent when chosen.
 * `space`: the chosen chip takes its space's colour (inside spaceStyle).
 */
export const chipClass = (selected: boolean, space = false) =>
  cn(
    "inline-flex h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-meta font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-9",
    !selected
      ? "border-subtle bg-surface text-muted-text hover:text-text"
      : space
        ? "border-space bg-space/15 text-text"
        : "border-transparent bg-primary-soft text-primary-soft-fg",
  );

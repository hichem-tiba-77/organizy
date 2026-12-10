import type { CSSProperties } from "react";

import type { SpaceColor } from "@/lib/api";

/** The 10 space colour tokens, in palette order (no red/green/amber: they carry meaning). */
export const SPACE_COLORS: SpaceColor[] = [
  "slate",
  "blue",
  "sky",
  "cyan",
  "teal",
  "indigo",
  "violet",
  "purple",
  "fuchsia",
  "pink",
];

export function isSpaceColor(
  value: string | null | undefined,
): value is SpaceColor {
  return SPACE_COLORS.includes(value as SpaceColor);
}

/**
 * Sets --space for a subtree, so `bg-space`, `text-space`, `border-space` and
 * `bg-space/10` all use this space's colour in both themes.
 */
export function spaceStyle(color: string | null | undefined): CSSProperties {
  const token = isSpaceColor(color) ? color : "slate";
  return { "--space": `var(--space-${token})` } as CSSProperties;
}

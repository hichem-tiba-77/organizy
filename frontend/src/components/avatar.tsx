import { useState } from "react";

import { cn } from "@/lib/utils";

import { useReconnects } from "@/lib/connection";
import { SPACE_COLORS, spaceStyle } from "@/lib/spaces";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Stable colour per name, picked from the space palette. */
export function avatarColor(name: string) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return SPACE_COLORS[Math.abs(hash) % SPACE_COLORS.length];
}

const SIZES = {
  xs: "size-6 text-micro",
  sm: "size-8 text-micro",
  md: "size-10 text-meta",
  lg: "size-14 text-section",
  xl: "size-24 text-title",
};

export function Avatar({
  name,
  photoUrl,
  size = "md",
  className,
  decorative = false,
}: {
  name: string;
  photoUrl?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
  /** Inside a control that has its own name (e.g. "Change photo"): hide the
   * avatar from screen readers so the control's name and content agree. */
  decorative?: boolean;
}) {
  const base = cn(
    "inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none",
    SIZES[size],
    className,
  );
  // Photos are never stored offline: fall back to the initials.
  // Each reconnection gives the photo another try.
  const attempt = `${useReconnects()} ${photoUrl}`;
  const [failed, setFailed] = useState<string | null>(null);
  if (photoUrl && failed !== attempt) {
    // Photos come from the protected API route (same-origin cookie), so next/image's
    // optimizer (which fetches without the cookie) can't be used here.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={decorative ? "" : name}
        onError={() => setFailed(attempt)}
        className={cn(base, "object-cover")}
      />
    );
  }
  const letters = size === "xs" ? initials(name).slice(0, 1) : initials(name);
  if (decorative) {
    // Drawn with CSS, not as text: the initials aren't part of the control's
    // content, so its name ("Add a photo") matches what it contains (WCAG 2.5.3).
    return (
      <span
        aria-hidden
        data-initials={letters}
        style={spaceStyle(avatarColor(name))}
        className={cn(
          base,
          "bg-space/20 text-text before:content-[attr(data-initials)]",
        )}
      />
    );
  }
  return (
    <span
      style={spaceStyle(avatarColor(name))}
      className={cn(base, "bg-space/20 text-text")}
      role="img"
      aria-label={name}
    >
      {letters}
    </span>
  );
}

export function AvatarStack({
  people,
  max = 3,
  size = "xs",
}: {
  people: { id: string; name: string; photoUrl?: string | null }[];
  max?: number;
  size?: keyof typeof SIZES;
}) {
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div className="flex items-center -space-x-1.5">
      {shown.map((p) => (
        <Avatar
          key={p.id}
          name={p.name}
          photoUrl={p.photoUrl}
          size={size}
          className="ring-2 ring-surface"
        />
      ))}
      {extra > 0 && (
        <span
          className={cn(
            "inline-grid place-items-center rounded-full bg-surface-sunken font-semibold text-muted-text ring-2 ring-surface",
            SIZES[size],
          )}
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

import { cn } from "@/lib/utils";
import { DynamicIcon, type IconName } from "lucide-react/dynamic";

import { spaceStyle } from "@/lib/spaces";

/** Emoji, or a lucide icon name such as "rocket". */
export function SpaceIcon({
  icon,
  className,
}: {
  icon?: string | null;
  className?: string;
}) {
  if (!icon) return null;
  if (/^[a-z0-9-]+$/.test(icon)) {
    return (
      <DynamicIcon
        name={icon as IconName}
        className={cn("size-4", className)}
        aria-hidden
      />
    );
  }
  return (
    <span className={cn("leading-none", className)} aria-hidden>
      {icon}
    </span>
  );
}

export function SpaceDot({
  color,
  className,
  label,
}: {
  color?: string | null;
  className?: string;
  label?: string;
}) {
  return (
    <span
      style={spaceStyle(color)}
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full bg-space",
        className,
      )}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
    />
  );
}

/** The space an item belongs to, the same way everywhere: dot and name. */
export function SpaceName({
  space,
  className,
}: {
  space?: { name: string; color: string } | null;
  className?: string;
}) {
  if (!space) return null;
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1.5 text-micro text-muted-text",
        className,
      )}
    >
      <SpaceDot color={space.color} className="size-2" />
      <span className="truncate">{space.name}</span>
    </span>
  );
}

/** Space name with its dot, tinted in the space colour. */
export function SpaceBadge({
  name,
  color,
  icon,
  className,
}: {
  name: string;
  color?: string | null;
  icon?: string | null;
  className?: string;
}) {
  return (
    <span
      style={spaceStyle(color)}
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1.5 rounded-full bg-space/12 px-2 text-micro font-medium text-text",
        className,
      )}
    >
      {icon ? (
        <SpaceIcon icon={icon} className="text-xs" />
      ) : (
        <SpaceDot color={color} className="size-2" />
      )}
      <span className="truncate">{name}</span>
    </span>
  );
}

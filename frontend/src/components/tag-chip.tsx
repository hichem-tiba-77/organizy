import { cn } from "@/lib/utils";
import { Heart, Sparkles, ThumbsDown, X } from "lucide-react";

import type { TagKind } from "@/lib/api";

export const TAG_META: Record<
  TagKind,
  { label: string; icon: typeof Heart; className: string }
> = {
  hobby: {
    label: "Hobbies",
    icon: Sparkles,
    className: "bg-tag-hobby text-tag-hobby-fg",
  },
  like: {
    label: "Likes",
    icon: Heart,
    className: "bg-tag-like text-tag-like-fg",
  },
  dislike: {
    label: "Dislikes",
    icon: ThumbsDown,
    className: "bg-tag-dislike text-tag-dislike-fg",
  },
};

export function TagChip({
  kind,
  value,
  onRemove,
  className,
}: {
  kind: TagKind;
  value: string;
  onRemove?: () => void;
  className?: string;
}) {
  const meta = TAG_META[kind];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full pr-2.5 pl-2 text-meta font-medium",
        meta.className,
        onRemove && "pr-1",
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {value}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${value}`}
          className="relative ml-0.5 grid size-6 place-items-center rounded-full after:absolute after:-inset-3 after:content-[''] hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:hover:bg-white/10"
        >
          <X className="size-3.5" />
        </button>
      )}
    </span>
  );
}

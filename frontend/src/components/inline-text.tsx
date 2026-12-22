"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Edit in place: shows text; tap/click turns it into an input. Enter or blur
 * saves (if changed and not empty), and so does closing the panel; Escape
 * cancels.
 */
export function InlineText({
  value,
  onSave,
  label,
  className,
  inputClassName,
  maxLength = 200,
  placeholder,
  multiline = false,
  allowEmpty = false,
}: {
  value: string;
  onSave: (value: string) => void;
  label: string;
  className?: string;
  inputClassName?: string;
  maxLength?: number;
  placeholder?: string;
  multiline?: boolean;
  /** Notes can be cleared; titles can't. */
  allowEmpty?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) ref.current?.select();
  }, [editing]);

  const start = () => {
    setDraft(value);
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if ((next || allowEmpty) && next !== value) onSave(next);
  };

  // Android Back closes the panel without a blur: save what was typed then too.
  const onLeave = useRef<(() => void) | null>(null);
  useEffect(() => {
    onLeave.current = editing ? commit : null;
  });
  useEffect(() => () => onLeave.current?.(), []);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={start}
        aria-label={`${label}: ${value || placeholder || ""}. Edit`}
        className={cn(
          "-mx-1.5 min-h-12 max-w-full min-w-12 rounded-md px-1.5 text-left transition-colors hover:bg-surface-sunken focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:min-h-0 lg:min-w-0",
          !value && "text-faint",
          multiline && "whitespace-pre-line",
          className,
        )}
      >
        {value || placeholder}
      </button>
    );
  }

  const shared = {
    ref,
    value: draft,
    maxLength,
    "aria-label": label,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) =>
      setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setEditing(false);
      } else if (e.key === "Enter" && (!multiline || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commit();
      }
    },
    className: cn(
      "-mx-1.5 w-full rounded-md bg-surface px-1.5 ring-2 ring-ring outline-none",
      className,
      inputClassName,
    ),
  };
  return multiline ? (
    <textarea
      rows={Math.min(10, Math.max(3, draft.split("\n").length + 1))}
      {...shared}
    />
  ) : (
    <input {...shared} />
  );
}

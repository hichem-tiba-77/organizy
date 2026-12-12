"use client";

import { Check, X } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A one-line "add" field with a visible Add button (and Cancel when the field
 * was opened on purpose). Enter still works; on a phone the button is the
 * obvious way. The buttons don't take focus, so the field keeps it and the
 * keyboard stays up for the next one.
 */
export function AddField({
  value,
  onChange,
  onSubmit,
  onCancel,
  label,
  placeholder,
  maxLength = 200,
  submitLabel = "Add",
  submitAriaLabel,
  autoFocus,
  keepFocus = true,
  onBlur,
  compact,
  pending,
  enterKeyHint = "done",
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  /**
   * Gets the trimmed text; never called with an empty one. Return the save's
   * promise to block a second add until it settles (a double tap).
   */
  onSubmit: (value: string) => void | Promise<unknown>;
  /** Shows a Cancel button; Escape does the same. */
  onCancel?: () => void;
  label: string;
  placeholder?: string;
  maxLength?: number;
  submitLabel?: string;
  /** A fuller name for screen readers ("Add task"); keep the visible word in it. */
  submitAriaLabel?: string;
  autoFocus?: boolean;
  /** Back to the field after adding, ready for the next one. */
  keepFocus?: boolean;
  onBlur?: () => void;
  /** Icon-only buttons, for tight rows (the label is still read out). */
  compact?: boolean;
  /** While the server works: no second tap, no double add. */
  pending?: boolean;
  /** "next" when the field stays open for another one. */
  enterKeyHint?: "done" | "next";
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  // Set at once on submit (state alone would let a double tap through).
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const busy = pending || saving;
  const empty = !value.trim();
  const noBlur = (e: React.MouseEvent) => e.preventDefault();
  return (
    <form
      className={cn("flex items-center gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault();
        if (empty || busy || inFlight.current) return;
        const result = onSubmit(value.trim());
        if (result instanceof Promise) {
          inFlight.current = true;
          setSaving(true);
          result
            .catch(() => {}) // the mutation's toast explains it
            .finally(() => {
              inFlight.current = false;
              setSaving(false);
            });
        }
        if (keepFocus) ref.current?.focus();
      }}
    >
      <Input
        ref={ref}
        autoFocus={autoFocus}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        // Leaving for our own buttons (Tab to Cancel) is not leaving the field.
        onBlur={(e) => {
          if (e.currentTarget.form?.contains(e.relatedTarget as Node)) return;
          onBlur?.();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && onCancel) {
            e.stopPropagation();
            onCancel();
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        enterKeyHint={enterKeyHint}
        className="min-w-0 flex-1 text-text"
      />
      <Button
        type="submit"
        disabled={empty || busy}
        onMouseDown={noBlur}
        size={compact ? "icon" : "default"}
        aria-label={submitAriaLabel ?? (compact ? submitLabel : undefined)}
        className="shrink-0"
      >
        {/* Words like the Ideas page and quick add; an icon only when tight. */}
        {compact ? <Check aria-hidden /> : submitLabel}
      </Button>
      {onCancel && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cancel"
          onMouseDown={noBlur}
          onClick={onCancel}
          className="shrink-0 text-muted-text"
        >
          <X />
        </Button>
      )}
    </form>
  );
}

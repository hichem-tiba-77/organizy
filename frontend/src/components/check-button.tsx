"use client";

import { motion, useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";

/**
 * Round check (tasks, steps, pins). 48px hit area around a 22px circle; the
 * tick draws itself when checked (a plain fade with reduced motion).
 */
export function CheckButton({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "group/check -m-3 grid size-12 shrink-0 place-items-center rounded-full focus-visible:outline-none disabled:opacity-50",
        className,
      )}
    >
      <span
        className={cn(
          "grid size-[22px] place-items-center rounded-full border-2 transition-colors duration-150 group-focus-visible/check:ring-2 group-focus-visible/check:ring-ring group-focus-visible/check:ring-offset-2 group-focus-visible/check:ring-offset-surface",
          checked
            ? "border-success bg-success text-success-fg"
            : "border-control text-transparent group-hover/check:border-success",
        )}
      >
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none" aria-hidden>
          <motion.path
            d="M3.5 8.5 6.5 11.5 12.5 5"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={
              reduce
                ? { opacity: checked ? 1 : 0 }
                : { pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }
            }
            transition={{ duration: 0.2, ease: "easeOut" }}
          />
        </svg>
      </span>
    </button>
  );
}

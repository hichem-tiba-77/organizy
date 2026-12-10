"use client";

import { Kbd } from "@/components/kbd";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { SHORTCUTS } from "@/lib/shortcuts";

import { useShell } from "./shell-context";

/** "?" cheat sheet (desktop keyboard shortcuts). */
export function ShortcutsDialog() {
  const { helpOpen, setHelpOpen } = useShell();
  return (
    <ResponsiveDialog
      open={helpOpen}
      onOpenChange={setHelpOpen}
      title="Keyboard shortcuts"
    >
      <dl className="flex flex-col">
        {SHORTCUTS.map((s) => (
          <div
            key={s.keys}
            className="flex min-h-10 items-center justify-between gap-4 border-b border-subtle last:border-0"
          >
            <dt className="text-body">{s.label}</dt>
            <dd className="flex gap-1">
              {s.keys.split(" ").map((k) => (
                <Kbd key={k} className="text-meta">
                  {k === "Ctrl" ? "Ctrl / ⌘" : k}
                </Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-meta text-muted-text">
        Single keys work when you are not typing in a field.
      </p>
    </ResponsiveDialog>
  );
}

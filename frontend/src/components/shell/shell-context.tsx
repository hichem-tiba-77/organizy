"use client";

import { createContext, useContext, useMemo, useState } from "react";

export type QuickAddKind = "task" | "idea";

type ShellState = {
  quickAdd: { open: boolean; kind: QuickAddKind; spaceId?: string };
  openQuickAdd: (kind?: QuickAddKind, spaceId?: string) => void;
  closeQuickAdd: () => void;
  /** Command palette; `text` pre-fills it (e.g. "t " for a task). */
  palette: { open: boolean; text: string };
  openPalette: (text?: string) => void;
  closePalette: () => void;
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
};

const ShellContext = createContext<ShellState | null>(null);

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const [quickAdd, setQuickAdd] = useState<ShellState["quickAdd"]>({
    open: false,
    kind: "task",
  });
  const [palette, setPalette] = useState({ open: false, text: "" });
  const [helpOpen, setHelpOpen] = useState(false);
  const value = useMemo<ShellState>(
    () => ({
      quickAdd,
      openQuickAdd: (kind = "task", spaceId) =>
        setQuickAdd({ open: true, kind, spaceId }),
      closeQuickAdd: () => setQuickAdd((q) => ({ ...q, open: false })),
      palette,
      openPalette: (text = "") => setPalette({ open: true, text }),
      closePalette: () => setPalette((p) => ({ ...p, open: false })),
      helpOpen,
      setHelpOpen,
    }),
    [quickAdd, palette, helpOpen],
  );
  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <ShellProvider>");
  return ctx;
}

"use client";

import { createContext, useContext, useMemo, useState } from "react";

export type QuickAddKind = "task" | "idea";

type ShellState = {
  quickAdd: { open: boolean; kind: QuickAddKind; spaceId?: string };
  openQuickAdd: (kind?: QuickAddKind, spaceId?: string) => void;
  closeQuickAdd: () => void;
};

const ShellContext = createContext<ShellState | null>(null);

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const [quickAdd, setQuickAdd] = useState<ShellState["quickAdd"]>({
    open: false,
    kind: "task",
  });
  const value = useMemo<ShellState>(
    () => ({
      quickAdd,
      openQuickAdd: (kind = "task", spaceId) =>
        setQuickAdd({ open: true, kind, spaceId }),
      closeQuickAdd: () => setQuickAdd((q) => ({ ...q, open: false })),
    }),
    [quickAdd],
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

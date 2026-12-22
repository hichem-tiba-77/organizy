"use client";

import { useState } from "react";

/**
 * Where the keyboard was before a dialog opened, and back there when it closes.
 * Radix only does this for a dialog with its own trigger; ours are opened from
 * anywhere, so focus fell back to the top of the page. Read while the opening
 * render runs: later, a field with autoFocus already has the focus.
 */
export function useReturnFocus(open: boolean) {
  const [was, setWas] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== was) {
    setWas(open);
    if (open && typeof document !== "undefined") {
      const el = document.activeElement;
      setOpener(el instanceof HTMLElement && el !== document.body ? el : null);
    }
  }
  return (e: Event) => {
    if (!opener?.isConnected) return;
    e.preventDefault();
    opener.focus({ preventScroll: true });
  };
}

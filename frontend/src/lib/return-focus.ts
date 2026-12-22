"use client";

import { useRef } from "react";

/**
 * Where the keyboard was before a dialog opened, and back there when it closes.
 * Radix only does this for a dialog with its own trigger; ours are opened from
 * anywhere, so focus fell back to the top of the page.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    remember: () => {
      const el = document.activeElement;
      opener.current =
        el instanceof HTMLElement && el !== document.body ? el : null;
    },
    onCloseAutoFocus: (e: Event) => {
      const el = opener.current;
      opener.current = null;
      if (!el?.isConnected) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
    },
  };
}

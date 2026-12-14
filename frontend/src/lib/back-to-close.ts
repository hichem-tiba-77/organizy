"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Watcher = { onclose: (() => void) | null; destroy: () => void };
type WatcherCtor = new () => Watcher;

/**
 * The Android back gesture closes an open sheet instead of leaving the page.
 *
 * Uses the browser's CloseWatcher (Chrome 126+, the PWA's engine): while the
 * sheet is open, Back (or Escape) asks the watcher to close it, and history is
 * left alone, so closing a sheet and navigating in the same tap (pick a result
 * in the palette, "Create space" then go to it) can't race. Stacked sheets
 * close one per Back. Where CloseWatcher is missing nothing changes.
 * (Task panels don't need this: they live in the URL, `?task=`.)
 */
export function useBackToClose(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    const Ctor = (window as unknown as { CloseWatcher?: WatcherCtor })
      .CloseWatcher;
    if (!open || !Ctor) return;
    // Every sheet opens from a tap, so each gets its own watcher; one opened
    // without a user gesture would share the previous one's Back.
    let watcher: Watcher;
    try {
      watcher = new Ctor();
    } catch {
      return; // Back then just navigates, as before
    }
    watcher.onclose = () => closeRef.current();
    return () => watcher.destroy();
  }, [open]);
}

/**
 * Open state for Radix menus and popovers that Back also closes. Works both
 * controlled (`open` given: Back calls onOpenChange(false), the owner decides)
 * and uncontrolled (kept here). Returns [open, setOpen] for the Radix Root.
 */
export function useBackClosableOpen(
  openProp: boolean | undefined,
  defaultOpen: boolean | undefined,
  onOpenChange: ((open: boolean) => void) | undefined,
): [boolean, (open: boolean) => void] {
  const [inner, setInner] = useState(defaultOpen ?? false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : inner;
  const setOpen = useCallback(
    (next: boolean) => {
      if (!controlled) setInner(next);
      onOpenChange?.(next);
    },
    [controlled, onOpenChange],
  );
  useBackToClose(open, () => setOpen(false));
  return [open, setOpen];
}

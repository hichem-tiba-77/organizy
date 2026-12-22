"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import { useSamePage } from "@/lib/same-page";

export type PanelKey = "task";

/** The URL for `pathname?search` with panel `key` set to `id` (or removed when null). */
export function panelHref(
  pathname: string,
  search: string,
  key: PanelKey,
  id: string | null,
): string {
  const next = new URLSearchParams(search);
  if (id === null) next.delete(key);
  else next.set(key, id);
  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * The URL useOpenPanel last pushed. Closing a panel goes back one history entry
 * only while we are still on exactly that URL; a panel reached through a link,
 * a reload or another push (quick add) has no entry of its own to go back to.
 */
let pushedHref: string | null = null;

/** How to close the panel showing at `current`: Back (like the gesture) or replace the URL. */
export function closeAction(
  pushed: string | null,
  current: string,
): "back" | "replace" {
  return pushed !== null && pushed === current ? "back" : "replace";
}

/** Called when the panel disappears from the URL (closed, or the back gesture). */
export function forgetPanelPush() {
  pushedHref = null;
}

/**
 * Detail panels live in the URL (?task=<id>), so they can be linked to and the
 * Android back gesture closes them. Returns a function that opens one on the
 * current page.
 */
export function useOpenPanel() {
  const samePage = useSamePage();
  return useCallback(
    (key: PanelKey, id: string, options?: { view?: string }) => {
      requestedView = options?.view ?? null;
      // The URL is read when opening, not when rendering: overlays outside a
      // Suspense boundary (quick add, the palette) can use this too, and a
      // toast's Open tapped after moving to another page opens it there.
      const { pathname, search } = window.location;
      const href = panelHref(pathname, search, key, id);
      // Switching panels while one is open replaces it, so one Back closes it.
      if (new URLSearchParams(search).get(key)) {
        samePage.replace(href);
      } else {
        pushedHref = href;
        samePage.push(href);
      }
    },
    [samePage],
  );
}

/**
 * The screen the panel being opened should start on (e.g. a swipe's "Move").
 * Every open sets it (null = the main screen), so it can't leak to a later
 * open; the panel reads it while rendering and clears it once open.
 */
let requestedView: string | null = null;
export const peekPanelView = () => requestedView;
export function clearPanelView() {
  requestedView = null;
}

/** The id of the open panel `key`, or null. */
export function usePanelId(key: PanelKey): string | null {
  return useSearchParams().get(key);
}

/** Close panel `key`: Back when the app opened it (like the gesture), else drop it from the URL. */
export function useClosePanel() {
  const router = useRouter();
  const samePage = useSamePage();
  const pathname = usePathname();
  const params = useSearchParams();
  return useCallback(
    (key: PanelKey) => {
      if (!params.get(key)) return;
      const search = params.toString();
      const current = search ? `${pathname}?${search}` : pathname;
      const action = closeAction(pushedHref, current);
      pushedHref = null;
      if (action === "back") router.back();
      else samePage.replace(panelHref(pathname, search, key, null));
    },
    [router, samePage, pathname, params],
  );
}

"use client";

import { useCallback, useState } from "react";

/**
 * Text typed in a quick field, kept while the app is open: closing a sheet by
 * accident (a tap outside) or looking at another page must not lose it. Only in
 * memory, so nothing personal is written to the device. Saving empties it:
 * callers set "" after a save, as they already did.
 */
const drafts = new Map<string, string>();

export function useDraft(key: string): [string, (text: string) => void] {
  const [state, setState] = useState({ key, text: drafts.get(key) ?? "" });
  // Another key (the next task's sheet): that one's draft.
  if (state.key !== key) setState({ key, text: drafts.get(key) ?? "" });
  const set = useCallback(
    (text: string) => {
      if (text) drafts.set(key, text);
      else drafts.delete(key);
      setState({ key, text });
    },
    [key],
  );
  return [state.key === key ? state.text : (drafts.get(key) ?? ""), set];
}

/** Logout, and tests. */
export const clearDrafts = () => drafts.clear();

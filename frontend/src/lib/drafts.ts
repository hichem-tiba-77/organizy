"use client";

import { useCallback, useState } from "react";

/**
 * Text typed in a quick field, kept while the app is open: closing a sheet by
 * accident (a tap outside) or looking at another page must not lose it. Only in
 * memory, so nothing personal is written to the device. Callers set "" when
 * they send it, and give it back if that fails: `set((now) => now || text)`,
 * so newer typing always wins.
 */
const drafts = new Map<string, string>();

export function putDraft(key: string, text: string) {
  if (text) drafts.set(key, text);
  else drafts.delete(key);
}

type Update = string | ((now: string) => string);

export function useDraft(key: string): [string, (text: Update) => void] {
  const [state, setState] = useState({ key, text: drafts.get(key) ?? "" });
  // Another key (the next task's sheet): that one's draft.
  if (state.key !== key) setState({ key, text: drafts.get(key) ?? "" });
  const set = useCallback(
    (update: Update) => {
      const text =
        typeof update === "string" ? update : update(drafts.get(key) ?? "");
      putDraft(key, text);
      // A late answer for a field that shows another key by now changes only
      // the stored draft.
      setState((s) => (s.key === key ? { key, text } : s));
    },
    [key],
  );
  return [state.key === key ? state.text : (drafts.get(key) ?? ""), set];
}

/** Logout, and tests. */
export const clearDrafts = () => drafts.clear();

"use client";

import { useCallback, useRef, useState } from "react";

/**
 * One save at a time. A double tap fires two submit events before React
 * re-renders (and before TanStack Query's isPending turns true), so a
 * `disabled={isPending}` button alone still lets the second one through.
 * The ref answers at once; `pending` is for the button's look.
 */
export function useSingleFlight() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const run = useCallback((save: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    save()
      .catch(() => {}) // the mutation's own toast reports the error
      .finally(() => {
        busy.current = false;
        setPending(false);
      });
  }, []);
  return [run, pending] as const;
}

"use client";

import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useOnline } from "@/lib/connection";
import { formatUpdatedAt } from "@/lib/dates";
import { useWaiting } from "@/lib/outbox";
import { screenDataFrom } from "@/lib/persist";

export const changes = (n: number) => `${n} change${n === 1 ? "" : "s"}`;

/** Something on this screen has never been loaded, so there is nothing to show. */
function useMissingData(): boolean {
  const cache = useQueryClient().getQueryCache();
  return useSyncExternalStore(
    (cb) => cache.subscribe(cb),
    () =>
      cache
        .getAll()
        .some(
          (q) =>
            q.isActive() &&
            q.state.data === undefined &&
            q.state.fetchStatus === "paused",
        ),
    () => false,
  );
}

/**
 * "Offline: showing your last data from 14:05". Waits a moment before showing,
 * so a one-second blip doesn't flash a bar across the page.
 */
export function OfflineBanner() {
  const queryClient = useQueryClient();
  const restoring = useIsRestoring();
  const online = useOnline();
  const missing = useMissingData();
  const waiting = useWaiting();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (online) return;
    const timer = setTimeout(() => setSettled(true), 1_500);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [online]);

  const show = !online && settled && !restoring;
  const at = show ? screenDataFrom(queryClient) : 0;
  return (
    // Always mounted: screen readers only announce text that appears INSIDE an
    // existing status region.
    <div role="status" className="mx-auto w-full max-w-5xl px-4 lg:px-8">
      {show && (
        <p className="mt-3 flex items-center gap-2 rounded-card border border-subtle bg-surface-sunken px-3 py-2 text-meta text-muted-text">
          <CloudOff className="size-4 shrink-0" aria-hidden />
          <span>
            {at
              ? `Offline: showing your last data from ${formatUpdatedAt(at)}.`
              : "Offline: nothing is saved for this page yet."}
            {at > 0 && missing && " Some of this page wasn’t downloaded."}
            {waiting > 0 && (
              <strong className="font-medium text-text">
                {` ${changes(waiting)} waiting to sync.`}
              </strong>
            )}
          </span>
        </p>
      )}
    </div>
  );
}

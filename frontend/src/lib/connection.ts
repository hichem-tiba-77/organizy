// Is the SERVER reachable? Not only "does the phone have a network": the home
// server can be off while the phone is online. TanStack Query's onlineManager
// holds the answer, so queries pause while offline (cached data stays on
// screen, no error toasts) and refetch when the server is back.
import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

const RETRY_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let probing: Promise<boolean> | undefined;

async function healthy(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const res = await fetch("/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function retryLater() {
  clearTimeout(timer);
  timer = setTimeout(() => void probe(), RETRY_MS);
}

/** Ask the server now; keeps asking every 10 s while it doesn't answer. */
export function probe(): Promise<boolean> {
  probing ??= healthy()
    .then((ok) => {
      clearTimeout(timer);
      onlineManager.setOnline(ok);
      if (!ok) retryLater();
      return ok;
    })
    .finally(() => (probing = undefined));
  return probing;
}

/** A request got no answer (or a proxy said the server is down). */
export function reportUnreachable() {
  if (typeof window === "undefined") return;
  if (onlineManager.isOnline()) {
    onlineManager.setOnline(false);
    // One lost request is often a blip: check again soon.
    clearTimeout(timer);
    timer = setTimeout(() => void probe(), 1_000);
  }
}

/** Follow the phone's network and the server. Returns the cleanup. */
export function watchConnection(): () => void {
  const onOffline = () => {
    onlineManager.setOnline(false);
    retryLater();
  };
  const onOnline = () => void probe();
  const onVisible = () => {
    if (document.visibilityState === "visible" && !onlineManager.isOnline())
      void probe();
  };
  // Replaces the default listener, which trusts the browser's "online" event.
  onlineManager.setEventListener(() => {
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  });
  void probe();
  return () => {
    clearTimeout(timer);
    onlineManager.setEventListener(() => undefined);
  };
}

let reconnects = 0;
if (typeof window !== "undefined") {
  let was = true;
  onlineManager.subscribe((online) => {
    if (online && !was) reconnects++;
    was = online;
  });
}

/** Goes up by one each time the server comes back: "try again now". */
export function useReconnects(): number {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => reconnects,
    () => 0,
  );
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
    () => true,
  );
}

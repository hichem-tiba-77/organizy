// Is the SERVER reachable? Not only "does the phone have a network": the home
// server can be off while the phone is online. TanStack Query's onlineManager
// holds the answer, so queries pause while offline (cached data stays on
// screen, no error toasts) and refetch when the server is back.
import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { flush, loadOutbox, waiting } from "@/lib/outbox";

const RETRY_MS = 10_000;
const PROBE_TIMEOUT_MS = 5_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let probing: Promise<boolean> | undefined;

// The server is there, but a login page in front of it (Cloudflare Access)
// wants the user again. Only opening a page can show that login.
let signIn = false;
const signInListeners = new Set<() => void>();
function setSignIn(value: boolean) {
  if (signIn === value) return;
  signIn = value;
  signInListeners.forEach((cb) => cb());
}
export const needsSignIn = () => signIn;

async function healthy(): Promise<boolean> {
  if (!navigator.onLine) {
    setSignIn(false);
    return false;
  }
  try {
    const res = await fetch("/health", {
      cache: "no-store",
      // /health never redirects by itself. Followed, a redirect to another
      // site fails like a missing network, and the two couldn't be told apart.
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    setSignIn(res.type === "opaqueredirect");
    return res.ok;
  } catch {
    setSignIn(false);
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
    .then(async (up) => {
      // Send what waits first: screens refetch as soon as we are online.
      const ok = up && (await flush());
      clearTimeout(timer);
      onlineManager.setOnline(ok);
      if (!ok) retryLater();
      // Added in the last instant, while still offline.
      else if (waiting() > 0) void flush();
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

/**
 * The app just opened: changes from last time go out before anything is
 * refetched, or the screens would briefly show the state without them.
 */
export async function sendFirst() {
  await loadOutbox();
  if (waiting() === 0) return;
  onlineManager.setOnline(false);
  void probe();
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

export function useNeedsSignIn(): boolean {
  return useSyncExternalStore(
    (cb) => {
      signInListeners.add(cb);
      return () => signInListeners.delete(cb);
    },
    needsSignIn,
    () => false,
  );
}

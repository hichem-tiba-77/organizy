// Decision 27: a delete is sent after the toast's Undo window (UNDO_MS), not at
// once, so Undo just cancels it. flush() sends everything still waiting (the
// tab is being hidden or closed).

import { setLeaving } from "@/lib/leaving";

export type DeferredQueue = {
  /** Run `job` after the delay; the same id replaces a waiting job. */
  schedule: (id: string, job: () => void) => void;
  /** Undo: drop a waiting job. False when it already ran (or never existed). */
  cancel: (id: string) => boolean;
  /** Run every waiting job now. */
  flush: () => void;
  pending: () => string[];
};

export function createDeferredQueue(delayMs: number): DeferredQueue {
  const jobs = new Map<
    string,
    { job: () => void; timer: ReturnType<typeof setTimeout> }
  >();
  const run = (id: string) => {
    const entry = jobs.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    jobs.delete(id);
    entry.job();
  };
  return {
    schedule(id, job) {
      const old = jobs.get(id);
      if (old) clearTimeout(old.timer);
      jobs.set(id, { job, timer: setTimeout(() => run(id), delayMs) });
    },
    cancel(id) {
      const entry = jobs.get(id);
      if (!entry) return false;
      clearTimeout(entry.timer);
      jobs.delete(id);
      return true;
    },
    flush() {
      for (const id of [...jobs.keys()]) run(id);
    },
    pending: () => [...jobs.keys()],
  };
}

/** How long a toast with Undo stays: long enough to read it and reach it. */
export const UNDO_MS = 8000;

/** The app's one queue for deferred deletes (a little over a toast). */
export const deferredDeletes = createDeferredQueue(UNDO_MS + 500);

if (typeof window !== "undefined") {
  // Hiding the tab (switching app, closing it) sends the waiting deletes.
  window.addEventListener("pagehide", () => {
    setLeaving(true);
    deferredDeletes.flush();
  });
  // Back from the browser's page cache: a normal page again.
  window.addEventListener("pageshow", () => setLeaving(false));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") deferredDeletes.flush();
  });
}

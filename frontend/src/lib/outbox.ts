// The outbox (decision 41). Every everyday write goes through here: it is stored
// as a plain request (method, path, body) in IndexedDB FIRST, then sent, one at
// a time and in the order it was made. Online that takes a moment and the caller
// gets the server's answer as usual. When the server can't be reached the rest
// stays stored, and goes out before screens refetch once it answers again
// (lib/connection). So an older change can never overtake a newer one, and a
// write survives Android closing the app half way.
//
// Safe to send twice: creates carry an id picked here (services/replay.py),
// edits set values, and deleting something already gone counts as done.
import { get, set, update } from "idb-keyval";
import { useSyncExternalStore } from "react";

import { clearNotedDeletes, notedDeletes } from "@/lib/leaving";

export type Change = {
  id: string;
  method: string;
  /** Path and query, e.g. /api/tasks/123 */
  path: string;
  body: string | null;
  /** Times the server crashed (500) on it. */
  tries: number;
  /** Sent at least once: the server may have it, even if no answer came. */
  attempted?: boolean;
};

export type SyncResult = {
  sent: number;
  refused: string[];
  /** The server stopped answering part way: try again later. */
  unreachable: boolean;
};

const KEY = "organizy:outbox";
const MAX_TRIES = 3;
const SEND_TIMEOUT_MS = 15_000;

// --- What may wait --------------------------------------------------------------

const ID = "[^/]+";
const WAITS: [methods: string, path: string][] = [
  ["POST", "/api/tasks"],
  ["PUT", "/api/tasks/order"],
  ["PATCH|DELETE", `/api/tasks/${ID}`],
  ["POST", `/api/tasks/${ID}/(complete|reopen|move|steps)`],
  ["PUT", `/api/tasks/${ID}/(people|steps/order)`],
  ["PUT", `/api/tasks/${ID}/occurrences/${ID}`],
  ["PUT|DELETE", `/api/tasks/${ID}/recurrence`],
  ["PATCH|DELETE", `/api/steps/${ID}`],
  ["POST", "/api/pins"],
  ["PUT", "/api/pins/order"],
  ["PATCH|DELETE", `/api/pins/${ID}`],
  ["POST", "/api/ideas"],
  ["PATCH|DELETE", `/api/ideas/${ID}`],
  ["POST", `/api/ideas/${ID}/convert`],
  ["POST", "/api/events"],
  ["PATCH|DELETE", `/api/events/${ID}`],
  ["PUT", `/api/events/${ID}/people`],
  ["POST", "/api/people"],
  ["PATCH", `/api/people/${ID}`],
  ["PUT", `/api/people/${ID}/(contacts|family|jobs|tags|custom-fields|spaces)`],
  ["POST", `/api/people/${ID}/(notes|logs)`],
  ["PATCH|DELETE", `/api/(person-notes|contact-logs)/${ID}`],
  ["POST", "/api/spaces"],
  ["PUT", "/api/spaces/order"],
  ["PATCH", `/api/spaces/${ID}`],
  ["POST", `/api/spaces/${ID}/(archive|unarchive|departments)`],
  ["PUT", `/api/spaces/${ID}/departments/order`],
  ["PATCH", `/api/departments/${ID}`],
];
const RULES = WAITS.map(
  ([methods, path]) => new RegExp(`^(${methods}) ${path}$`),
);

/**
 * Everything else needs the server now: login, photos, "move unfinished" (the
 * server picks the pins), and deleting a space, a department or a person.
 */
export const canWait = (method: string, path: string) =>
  path !== "/api/pins/carry-over" &&
  RULES.some((r) => r.test(`${method} ${path}`));

// --- The queue --------------------------------------------------------------------

let count = 0;
const listeners = new Set<() => void>();
function setCount(n: number) {
  if (n === count) return;
  count = n;
  listeners.forEach((l) => l());
}

let loading: Promise<void> | undefined;
/** Read how many changes wait from an earlier session (once). */
export function loadOutbox(): Promise<void> {
  loading ??= (async () => {
    try {
      // Deletes the last page had no time to store (lib/leaving).
      const noted = notedDeletes();
      if (noted.length > 0) {
        await edit((list) => [
          ...list,
          ...noted
            .filter(
              (p) => !list.some((c) => c.path === p && c.method === "DELETE"),
            )
            .map((path) => ({
              ...newChange({ method: "DELETE", path, body: null }),
              attempted: true,
            })),
        ]);
        clearNotedDeletes();
      }
      setCount((await get<Change[]>(KEY))?.length ?? 0);
    } catch {
      // No IndexedDB (private mode): nothing can wait.
    }
  })();
  return loading;
}

export const waiting = () => count;

export function useWaiting(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    waiting,
    () => 0,
  );
}

async function edit(change: (list: Change[]) => Change[]) {
  let size = 0;
  await update<Change[]>(KEY, (list) => {
    const next = change(list ?? []);
    size = next.length;
    return next;
  });
  setCount(size);
}

/**
 * What a caller hears when it isn't the server's own answer:
 *   unreachable  stored, the server doesn't answer
 *   kept         stored behind others, or sent by another tab
 *   login        stored, the session has ended
 */
export type Kept = "unreachable" | "kept" | "login";

/** Callers still waiting for an answer, by change id. */
const callers = new Map<string, (answer: Response | Kept) => void>();

/** Check then uncheck (or complete then reopen): what undoes `c`, if anything. */
function opposite(c: Pick<Change, "method" | "path" | "body">) {
  if (c.method === "PATCH" && c.body === '{"done":true}')
    return { ...c, body: '{"done":false}' };
  if (c.method === "PATCH" && c.body === '{"done":false}')
    return { ...c, body: '{"done":true}' };
  if (c.path.endsWith("/reopen"))
    return { ...c, path: c.path.replace(/reopen$/, "complete") };
  return null;
}

/**
 * Store a change. Rejects when it can't be stored.
 *
 * A change that undoes one still waiting removes it, and neither is sent.
 * Sending both would not be the same: checking the last step completes the
 * task, and unchecking it never reopens it. Only when the first was never sent
 * (the server may have it), and for complete/reopen only when nothing came
 * between: a step checked in between would complete the task again.
 */
async function store(change: Change, mayCancel: boolean) {
  const undone = mayCancel ? opposite(change) : null;
  await edit((list) => {
    const at = undone
      ? list.findLastIndex(
          (c) =>
            c.method === undone.method &&
            c.path === undone.path &&
            c.body === undone.body,
        )
      : -1;
    const cancels =
      at >= 0 &&
      !list[at].attempted &&
      (change.method === "PATCH" || at === list.length - 1);
    return cancels ? list.filter((_, i) => i !== at) : [...list, change];
  });
}

type Write = Pick<Change, "method" | "path" | "body">;
const newChange = (w: Write): Change => ({
  ...w,
  id: crypto.randomUUID(),
  tries: 0,
});

/** Offline: keep the change for later. */
export const keep = (w: Write) => store(newChange(w), true);

/** Online: store, send in turn, and give the server's answer. */
export async function sendInTurn(w: Write): Promise<Response | Kept> {
  const change = newChange(w);
  await store(change, false);
  return new Promise((resolve) => {
    // Only once stored: a caller whose change isn't in the list any more was
    // answered elsewhere (sendAll).
    callers.set(change.id, resolve);
    void flush();
  });
}

/**
 * A delete as the page goes away (its Undo window cut short): `direct` is
 * already on its way and outlives the page, the stored copy is the safety net.
 * Deleting twice is harmless.
 */
export async function sendAndStore(
  w: Write,
  direct: Promise<Response>,
): Promise<Response | Kept> {
  const change = { ...newChange(w), attempted: true };
  const stored = store(change, false).catch(() => {});
  const response = await direct.catch(() => null);
  await stored;
  if (!response || response.status >= 500) return "unreachable";
  if (response.status === 401) return "login";
  await edit((l) => l.filter((c) => c.id !== change.id)).catch(() => {});
  return response;
}

function answer(id: string, value: Response | Kept) {
  callers.get(id)?.(value);
  callers.delete(id);
}

/** Logout: nothing stays on the device. */
export async function clearOutbox() {
  clearNotedDeletes();
  await set(KEY, []).catch(() => {});
  setCount(0);
}

// --- Sending -----------------------------------------------------------------------

/** The answer means "it's already so": an earlier try got through. */
function alreadyDone(c: Change, status: number) {
  if (c.method === "DELETE")
    return status === 404 || (status === 409 && c.path.endsWith("/recurrence"));
  if (status === 409) return /\/reopen$|^\/api\/pins$/.test(c.path);
  // An order made of an older list: the server's own order is fine.
  return status === 422 && c.path.endsWith("/order");
}

/** Next's rewrite also answers 500 when the backend is simply down. */
const serverIsUp = () =>
  fetch("/health", {
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  }).then(
    (r) => r.ok,
    () => false,
  );

/** The server's answer, or null when it can't be reached. */
async function send(c: Change): Promise<Response | null> {
  try {
    const response = await fetch(c.path, {
      method: c.method,
      body: c.body,
      headers: c.body ? { "Content-Type": "application/json" } : undefined,
      credentials: "same-origin",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      // Finishes even if the page closes (the browser's limit is 64 kB).
      keepalive: (c.body?.length ?? 0) < 20_000,
    });
    if ([429, 502, 503, 504].includes(response.status)) return null;
    if (response.status === 500 && !(await serverIsUp())) return null;
    return response;
  } catch {
    return null;
  }
}

async function reasonOf(response: Response) {
  if (response.status >= 500) return "The server had a problem with it";
  const detail = await response.json().then(
    (b: { detail?: unknown }) => b.detail,
    () => null,
  );
  if (typeof detail === "string") return detail;
  // 422 from Pydantic: a list of {loc, msg}.
  const msg: unknown = Array.isArray(detail) ? detail[0]?.msg : null;
  return typeof msg === "string"
    ? msg.replace(/^Value error, /, "")
    : "The server refused it";
}

/**
 * The words in a refused change, so nothing typed is lost with it: they are
 * shown with the reason. Ids and settings say nothing to the reader.
 */
export function typedText(body: string | null): string {
  const words: string[] = [];
  const TYPED =
    /^(title|description|text|details|name|full_name|nickname|value|label|company|role|note|notes|waiting_on_text|location)$/;
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string") {
      if (TYPED.test(key) && v.trim()) words.push(v.trim());
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  try {
    walk(JSON.parse(body ?? "null"));
  } catch {
    // Not JSON: nothing to show.
  }
  return words.join(", ").slice(0, 500);
}

async function sendAll(result: SyncResult) {
  for (;;) {
    const list = (await get<Change[]>(KEY)) ?? [];
    setCount(list.length);
    // Another tab sent it: that tab has the answer, the change is saved.
    for (const id of [...callers.keys()])
      if (!list.some((c) => c.id === id)) answer(id, "kept");
    const next = list[0];
    if (!next) return;
    if (!next.attempted)
      await edit((l) =>
        l.map((c) => (c.id === next.id ? { ...c, attempted: true } : c)),
      );
    const response = await send(next);
    if (!response) {
      result.unreachable = true;
      return;
    }
    const live = callers.has(next.id);
    const { status } = response;
    // Logged out: everything waits for the next login.
    if (status === 401) {
      answer(next.id, "login");
      return;
    }
    if (!live) {
      if (status === 403) return; // a wrong setup on the server: keep them
      if (status >= 500 && next.tries + 1 < MAX_TRIES) {
        await edit((l) =>
          l.map((c) => (c.id === next.id ? { ...c, tries: c.tries + 1 } : c)),
        );
        continue;
      }
      if (response.ok || alreadyDone(next, status)) result.sent++;
      else {
        const typed = typedText(next.body);
        const reason = await reasonOf(response);
        result.refused.push(typed ? `${reason}. You wrote: ${typed}` : reason);
      }
    }
    // By id, not "the first": a change may have been added meanwhile.
    await edit((l) => l.filter((c) => c.id !== next.id));
    answer(next.id, response);
  }
}

const synced = new Set<(r: SyncResult) => void>();
export function onSynced(cb: (r: SyncResult) => void) {
  synced.add(cb);
  return () => void synced.delete(cb);
}

let running: Promise<boolean> | undefined;
let again = false;
/**
 * Send everything that waits, oldest first. One sender at a time, all tabs.
 * False when the server can't be reached (the rest stays stored).
 */
export function flush(): Promise<boolean> {
  again = true;
  running ??= (async () => {
    const result: SyncResult = { sent: 0, refused: [], unreachable: false };
    try {
      await loadOutbox();
      while (again && !result.unreachable) {
        again = false;
        const work = () => sendAll(result);
        await (navigator.locks ? navigator.locks.request(KEY, work) : work());
      }
    } catch {
      // IndexedDB trouble: what is stored stays for the next try.
    }
    // Same tick as the last look at `again`: a later call starts a new run.
    running = undefined;
    // Behind something that stopped the run: stored, for the next one.
    for (const id of [...callers.keys()])
      answer(id, result.unreachable ? "unreachable" : "kept");
    if (result.sent + result.refused.length > 0)
      synced.forEach((cb) => cb(result));
    return !result.unreachable;
  })();
  return running;
}

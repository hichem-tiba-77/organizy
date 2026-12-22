import { onlineManager } from "@tanstack/react-query";
import createClient, { type Middleware } from "openapi-fetch";

import { probe, reportUnreachable } from "@/lib/connection";
import { forgetDelete, isLeaving, noteDelete } from "@/lib/leaving";
import {
  canWait,
  keep,
  sendAndStore,
  sendInTurn,
  waiting,
  type Kept,
} from "@/lib/outbox";

import type { paths } from "./schema";

/** An API call that failed. `detail` is FastAPI's error message when present. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: unknown,
    options?: { cause?: unknown },
  ) {
    super(ApiError.describe(status, detail), options);
    this.name = "ApiError";
  }

  static describe(status: number, detail: unknown): string {
    if (typeof detail === "string") return detail;
    // 422 from Pydantic: a list of {loc, msg}. Show the first message.
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
    if (status === 0) return "Can't reach the server";
    return `Request failed (${status})`;
  }
}

/** Fired on any 401, so the app can send the user to /login. */
export const UNAUTHORIZED_EVENT = "organizy:unauthorized";

export const notifyUnauthorized: Middleware = {
  onResponse({ request, response }) {
    const isAuthCall = new URL(request.url).pathname.startsWith("/api/auth/");
    if (
      response.status === 401 &&
      !isAuthCall &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return undefined;
  },
};

// In the browser everything goes to this origin (Next.js forwards /api to
// FastAPI). The fallback only matters outside a browser (tests, scripts).
const baseUrl =
  typeof window !== "undefined"
    ? window.location.origin
    : (process.env.BACKEND_URL ?? "http://127.0.0.1:8000");

/** A proxy answered for a server that is down. */
const GATEWAY_DOWN = new Set([502, 503, 504]);
const TIMEOUT_MS = 15_000;

/** Marks the answer of a write that was stored for later (lib/outbox). */
const QUEUED = "x-organizy-queued";
const queuedAnswer = () =>
  new Response("null", { status: 202, headers: { [QUEUED]: "1" } });
const NEEDS_CONNECTION = "You’re offline. This needs a connection.";

/** fetch, plus: notice when the server is unreachable (lib/connection). */
async function send(request: Request, timeoutMs?: number): Promise<Response> {
  try {
    const response = await fetch(
      request,
      timeoutMs
        ? {
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(timeoutMs),
            ]),
          }
        : undefined,
    );
    if (GATEWAY_DOWN.has(response.status)) reportUnreachable();
    // Next's rewrite answers 500 when the backend is down: ask /health.
    else if (response.status === 500 && typeof window !== "undefined")
      void probe();
    return response;
  } catch (e) {
    if (!request.signal.aborted) reportUnreachable();
    throw e;
  }
}

/**
 * Every API call goes through here. Offline, a read fails at once (TanStack
 * Query keeps the saved data on screen), and a write that can't wait says it
 * needs a connection. Writes that can wait go through the outbox, online too;
 * one that stays there is answered "queued" (see unwrap). Requests give up after 15 s: a powered-off home server never answers at all.
 */
export async function trackedFetch(request: Request): Promise<Response> {
  if (typeof window === "undefined") return fetch(request);
  const { pathname, search } = new URL(request.url);
  if (pathname.startsWith("/api/auth/")) return send(request);
  const { method } = request;
  if (method === "GET") {
    if (!onlineManager.isOnline()) throw new TypeError("offline");
    return send(request, TIMEOUT_MS);
  }
  if (!canWait(method, pathname)) {
    if (onlineManager.isOnline()) return send(request);
    return Response.json({ detail: NEEDS_CONNECTION }, { status: 503 });
  }

  // First of all, before anything that waits: a reload stops the page at once.
  const leaving = method === "DELETE" && isLeaving();
  if (leaving) noteDelete(pathname + search);

  const body = method === "DELETE" ? null : await request.clone().text();
  const write = { method, path: pathname + search, body: body || null };
  if (!onlineManager.isOnline()) {
    await keep(write);
    if (leaving) forgetDelete(write.path);
    return queuedAnswer();
  }
  let answer: Response | Kept;
  try {
    // Nothing waits, so nothing can be overtaken.
    const direct = leaving && waiting() === 0;
    answer = direct
      ? await sendAndStore(write, fetch(request))
      : await sendInTurn(write);
  } catch {
    return send(request); // can't store here (private mode): just send it
  }
  if (leaving) forgetDelete(write.path); // answered, or in the outbox
  if (answer instanceof Response) return answer;
  // Asks the server again soon, then sends what waits.
  if (answer === "unreachable") reportUnreachable();
  if (answer === "login") window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  return queuedAnswer();
}

/** The typed client. Every path, body and response is checked against schema.d.ts. */
export const api = createClient<paths>({
  baseUrl,
  credentials: "same-origin",
  fetch: trackedFetch,
});
api.use(notifyUnauthorized);

type Result<T> = { data?: T; error?: unknown; response: Response };

/**
 * Await an openapi-fetch call and return its data, or throw an ApiError.
 * TanStack Query hooks use this, so a failed request becomes a query/mutation error.
 *
 * A write that can wait (lib/outbox) also gives `queued`: what to show when it
 * was stored for later instead of sent. It may update other cached views too.
 */
export async function unwrap<T>(
  call: Promise<Result<T>>,
  queued?: () => T,
): Promise<T> {
  let result: Result<T>;
  try {
    result = await call;
  } catch (e) {
    // A cancelled request (TanStack Query aborting a stale fetch) is not an outage.
    if ((e as { name?: unknown } | null)?.name === "AbortError") throw e;
    throw new ApiError(0, null, { cause: e });
  }
  const { data, error, response } = result;
  if (response.headers.has(QUEUED)) return queued ? queued() : (null as T);
  if (!response.ok) {
    const detail =
      error && typeof error === "object" && "detail" in error
        ? error.detail
        : error;
    throw new ApiError(response.status, detail);
  }
  return data as T;
}

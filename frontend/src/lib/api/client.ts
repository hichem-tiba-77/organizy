import createClient, { type Middleware } from "openapi-fetch";

import { probe, reportUnreachable } from "@/lib/connection";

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
const READ_TIMEOUT_MS = 15_000;

/**
 * fetch that notices when the server is unreachable (lib/connection). Reads
 * give up after 15 s: a powered-off home server never answers at all.
 */
export async function trackedFetch(request: Request): Promise<Response> {
  const timeout =
    request.method === "GET" ? AbortSignal.timeout(READ_TIMEOUT_MS) : null;
  try {
    const response = await fetch(
      request,
      timeout
        ? { signal: AbortSignal.any([request.signal, timeout]) }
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
 */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await call;
  } catch (e) {
    // A cancelled request (TanStack Query aborting a stale fetch) is not an outage.
    if ((e as { name?: unknown } | null)?.name === "AbortError") throw e;
    throw new ApiError(0, null, { cause: e });
  }
  const { data, error, response } = result;
  if (!response.ok) {
    const detail =
      error && typeof error === "object" && "detail" in error
        ? error.detail
        : error;
    throw new ApiError(response.status, detail);
  }
  return data as T;
}

import { expect, type APIRequestContext, type Page } from "@playwright/test";

/** Unique, clearly fake names: everything an e2e test creates starts with "E2E". */
export function uniq(label: string): string {
  return `E2E ${label} ${Math.random().toString(36).slice(2, 7)}`;
}

/** Calls the API with the logged-in session (mutations need the Origin header:
 * the backend's CSRF check). Use it to set up data fast and to clean up. */
export function api(page: Page) {
  const origin = new URL(page.url() === "about:blank" ? process.env.E2E_BASE_URL ?? "http://localhost:3100" : page.url()).origin;
  const req: APIRequestContext = page.request;
  const headers = { Origin: origin };
  // Tests read API JSON loosely (they assert on it), so the default type is any.
  type Json = any;
  const ok = async (r: Awaited<ReturnType<APIRequestContext["get"]>>): Promise<Json> => {
    expect(r.ok(), `${r.url()} -> ${r.status()} ${await r.text()}`).toBeTruthy();
    return r.status() === 204 ? null : r.json();
  };
  return {
    get: async (url: string) => ok(await req.get(url)),
    post: async (url: string, data: unknown) => ok(await req.post(url, { data, headers })),
    patch: async (url: string, data: unknown) => ok(await req.patch(url, { data, headers })),
    put: async (url: string, data: unknown) => ok(await req.put(url, { data, headers })),
    del: async (url: string) => {
      const r = await req.delete(url, { headers });
      expect([200, 204, 404]).toContain(r.status());
    },
  };
}

/** Today in Africa/Algiers as YYYY-MM-DD (the sandbox's TZ). */
export function todayISO(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers" }).format(now);
}

import { describe, expect, it, vi } from "vitest";

import {
  ApiError,
  notifyUnauthorized,
  UNAUTHORIZED_EVENT,
  unwrap,
} from "./client";

const ok = (data: unknown) => ({
  data,
  response: new Response(null, { status: 200 }),
});

describe("unwrap", () => {
  it("returns data on success", async () => {
    await expect(unwrap(Promise.resolve(ok({ id: 1 })))).resolves.toEqual({
      id: 1,
    });
  });

  it("throws ApiError with FastAPI's detail", async () => {
    const call = Promise.resolve({
      error: { detail: "Task not found" },
      response: new Response(null, { status: 404 }),
    });
    await expect(unwrap(call)).rejects.toMatchObject({
      status: 404,
      message: "Task not found",
    });
  });

  it("uses the first Pydantic message on 422", async () => {
    const call = Promise.resolve({
      error: { detail: [{ loc: ["body", "title"], msg: "Field required" }] },
      response: new Response(null, { status: 422 }),
    });
    await expect(unwrap(call)).rejects.toThrow("Field required");
  });

  it("maps a network failure to status 0", async () => {
    const err = await unwrap(
      Promise.reject(new TypeError("fetch failed")),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(0);
  });
});

describe("unwrap aborts", () => {
  it("rethrows AbortError unchanged", async () => {
    const abort = new DOMException("aborted", "AbortError");
    await expect(unwrap(Promise.reject(abort))).rejects.toBe(abort);
  });
});

describe("401 handling", () => {
  async function respond(path: string, status: number) {
    const fired = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, fired);
    const request = new Request(`http://localhost${path}`);
    const response = new Response(null, { status });
    await notifyUnauthorized.onResponse!({ request, response } as never);
    window.removeEventListener(UNAUTHORIZED_EVENT, fired);
    return fired;
  }

  it("fires the unauthorized event on a 401 from a data route", async () => {
    expect(await respond("/api/spaces", 401)).toHaveBeenCalledOnce();
  });

  it("stays quiet for auth routes and other statuses", async () => {
    expect(await respond("/api/auth/me", 401)).not.toHaveBeenCalled();
    expect(await respond("/api/spaces", 404)).not.toHaveBeenCalled();
  });
});

import { onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (k: string) => disk.get(k),
  set: async (k: string, v: unknown) => void disk.set(k, v),
  del: async (k: string) => void disk.delete(k),
  update: async (k: string, f: (v: unknown) => unknown) =>
    void disk.set(k, f(disk.get(k))),
}));

import { api, UNAUTHORIZED_EVENT, unwrap } from "@/lib/api";
import { probe } from "@/lib/connection";

import {
  canWait,
  clearOutbox,
  flush,
  onSynced,
  waiting,
  type SyncResult,
  typedText,
} from "./outbox";

/** The server: what it was asked, and what it answers next. */
const asked: string[] = [];
const answers = vi.fn<(line: string) => number | "gone">();
const net = async (input: Request | string, init?: RequestInit) => {
  const url = new URL(
    typeof input === "string" ? input : input.url,
    "http://localhost",
  );
  const method = init?.method ?? (input as Request).method ?? "GET";
  if (url.pathname === "/health") {
    const up = answers("health") !== "gone";
    if (!up) throw new TypeError("Failed to fetch");
    return new Response("{}", { status: 200 });
  }
  const line = `${method} ${url.pathname}`;
  asked.push(line);
  const status = answers(line);
  if (status === "gone") throw new TypeError("Failed to fetch");
  return status === 204
    ? new Response(null, { status })
    : Response.json(status < 400 ? {} : { detail: `no: ${status}` }, {
        status,
      });
};

const results: SyncResult[] = [];
let stop: () => void;
beforeEach(async () => {
  asked.length = 0;
  results.length = 0;
  answers.mockReset().mockReturnValue(200);
  vi.stubGlobal("fetch", net);
  await clearOutbox();
  stop = onSynced((r) => results.push(r));
});
afterEach(() => {
  stop();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

const check = (id: string) =>
  unwrap(
    api.PATCH("/api/steps/{step_id}", {
      params: { path: { step_id: id } },
      body: { done: true },
    }),
    () => "queued" as never,
  );
const uncheck = (id: string) =>
  unwrap(
    api.PATCH("/api/steps/{step_id}", {
      params: { path: { step_id: id } },
      body: { done: false },
    }),
    () => "queued" as never,
  );
const addIdea = (text: string) =>
  unwrap(api.POST("/api/ideas", { body: { text } }), () => "queued" as never);

describe("what may wait", () => {
  it.each([
    ["POST", "/api/tasks"],
    ["PATCH", "/api/steps/s1"],
    ["PUT", "/api/tasks/t1/occurrences/2026-12-10"],
    ["DELETE", "/api/pins/p1"],
    ["POST", "/api/people/p1/notes"],
    ["PATCH", "/api/people/p1"],
    ["PUT", "/api/people/p1/contacts"],
    ["PUT", "/api/people/p1/custom-fields"],
    ["POST", "/api/spaces"],
    ["PATCH", "/api/spaces/s1"],
    ["POST", "/api/spaces/s1/archive"],
    ["POST", "/api/spaces/s1/departments"],
    ["PUT", "/api/spaces/s1/departments/order"],
    ["PATCH", "/api/departments/d1"],
    ["DELETE", "/api/tasks/t1/recurrence"],
    ["POST", "/api/ideas/i1/convert"],
  ])("%s %s waits", (method, path) => expect(canWait(method, path)).toBe(true));

  it.each([
    ["POST", "/api/auth/login"],
    ["POST", "/api/pins/carry-over"],
    ["PUT", "/api/people/p1/photo"],
    ["DELETE", "/api/people/p1"],
    ["DELETE", "/api/spaces/s1"],
    ["DELETE", "/api/departments/d1"],
  ])("%s %s needs the server", (method, path) =>
    expect(canWait(method, path)).toBe(false),
  );
});

describe("offline changes", () => {
  it("wait on the device, then go out in order when the server is back", async () => {
    onlineManager.setOnline(false);
    await expect(addIdea("one")).resolves.toBe("queued");
    await check("s1");
    await check("s2");
    expect(asked).toEqual([]);
    expect(waiting()).toBe(3);

    await probe();
    expect(asked).toEqual([
      "POST /api/ideas",
      "PATCH /api/steps/s1",
      "PATCH /api/steps/s2",
    ]);
    expect(waiting()).toBe(0);
    expect(results).toEqual([{ sent: 3, refused: [], unreachable: false }]);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("online, writes are sent one at a time, in the order they were made", async () => {
    await Promise.all([check("s1"), check("s2"), addIdea("one")]);
    expect(asked).toEqual([
      "PATCH /api/steps/s1",
      "PATCH /api/steps/s2",
      "POST /api/ideas",
    ]);
    expect(waiting()).toBe(0);
    expect(results).toEqual([]); // normal use shows no sync message
  });

  it("an older write that hangs can't overtake a newer one", async () => {
    answers.mockReturnValue("gone");
    const [first, second] = [check("s1"), addIdea("newer")];
    await expect(first).resolves.toBe("queued");
    await expect(second).resolves.toBe("queued");
    asked.length = 0;
    answers.mockReturnValue(200);
    await probe();
    expect(asked).toEqual(["PATCH /api/steps/s1", "POST /api/ideas"]);
  });

  it("check then uncheck offline sends nothing", async () => {
    onlineManager.setOnline(false);
    await check("s1");
    await check("s2");
    await uncheck("s1");
    expect(waiting()).toBe(1);
    await flush();
    expect(asked).toEqual(["PATCH /api/steps/s2"]);
  });

  it("a refused write online is the caller's error, not a sync message", async () => {
    answers.mockReturnValue(422);
    await expect(check("s1")).rejects.toThrow("no: 422");
    expect(waiting()).toBe(0);
    expect(results).toEqual([]);
  });

  it("only the backend is down (500 from the proxy): the write waits", async () => {
    answers.mockImplementation((l) => (l === "health" ? "gone" : 500));
    await expect(check("s1")).resolves.toBe("queued");
    expect(waiting()).toBe(1);
  });

  it("a write whose answer is lost waits too, and later ones stay behind it", async () => {
    answers.mockReturnValue("gone");
    await expect(check("s1")).resolves.toBe("queued");
    expect(onlineManager.isOnline()).toBe(false);
    await check("s2");
    expect(waiting()).toBe(2);
  });

  it("keeps the rest when the server goes away again half way", async () => {
    onlineManager.setOnline(false);
    await check("s1");
    await check("s2");
    answers.mockImplementation((l) => (l.endsWith("s2") ? "gone" : 200));
    await expect(flush()).resolves.toBe(false);
    expect(waiting()).toBe(1);
    expect(results[0]).toMatchObject({ sent: 1, unreachable: true });
  });

  it("drops a change the server refuses, says why, and goes on", async () => {
    onlineManager.setOnline(false);
    await check("s1");
    await check("s2");
    answers.mockImplementation((l) => (l.endsWith("s1") ? 404 : 200));
    await flush();
    expect(waiting()).toBe(0);
    expect(results).toEqual([
      { sent: 1, refused: ["no: 404"], unreachable: false },
    ]);
  });

  it("deleting something already gone counts as done", async () => {
    onlineManager.setOnline(false);
    await unwrap(
      api.DELETE("/api/pins/{pin_id}", { params: { path: { pin_id: "p1" } } }),
    );
    answers.mockReturnValue(404);
    await flush();
    expect(results[0]).toMatchObject({ sent: 1, refused: [] });
  });

  it("logged out meanwhile: everything stays for the next login", async () => {
    onlineManager.setOnline(false);
    await check("s1");
    answers.mockReturnValue(401);
    await flush();
    expect(waiting()).toBe(1);
    answers.mockReturnValue(200);
    await flush();
    expect(waiting()).toBe(0);
  });

  it("a backend that is down behind the proxy (500) loses nothing", async () => {
    onlineManager.setOnline(false);
    await check("s1");
    answers.mockImplementation((l) => (l === "health" ? "gone" : 500));
    for (let i = 0; i < 5; i++) await flush();
    expect(waiting()).toBe(1);
  });

  it("a change that crashes a healthy server is dropped after 3 tries", async () => {
    onlineManager.setOnline(false);
    await check("s1");
    await check("s2");
    answers.mockImplementation((l) => (l.endsWith("s1") ? 500 : 200));
    await flush();
    expect(asked.filter((l) => l.endsWith("s1"))).toHaveLength(3);
    expect(waiting()).toBe(0);
    expect(results[0].refused).toHaveLength(1);
  });

  it("what needs the server says so at once", async () => {
    onlineManager.setOnline(false);
    await expect(
      unwrap(
        api.DELETE("/api/spaces/{space_id}", {
          params: { path: { space_id: "s1" } },
        }),
      ),
    ).rejects.toThrow("You’re offline. This needs a connection.");
    expect(waiting()).toBe(0);
  });

  it("a check whose answer was lost is not cancelled: the server may have it", async () => {
    answers.mockReturnValue("gone");
    await check("s1");
    await uncheck("s1");
    expect(waiting()).toBe(2);
  });

  it("complete, check a step, reopen: all three go out, in order", async () => {
    onlineManager.setOnline(false);
    const task = (path: "complete" | "reopen") =>
      unwrap(
        api.POST(`/api/tasks/{task_id}/${path}`, {
          params: { path: { task_id: "t1" } },
        }),
        () => "queued" as never,
      );
    await task("complete");
    await check("s1");
    await task("reopen");
    expect(waiting()).toBe(3);
    await flush();
    await task("complete");
    await task("reopen"); // nothing in between: they cancel out
    expect(waiting()).toBe(0);
  });

  it("the session ended: the change is kept, not reported as failed", async () => {
    const login = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, login);
    answers.mockReturnValue(401);
    await expect(addIdea("one")).resolves.toBe("queued");
    window.removeEventListener(UNAUTHORIZED_EVENT, login);
    expect(login).toHaveBeenCalled();
    expect(waiting()).toBe(1);
    expect(onlineManager.isOnline()).toBe(true);
  });

  describe("a delete as the page goes away", () => {
    const remove = () =>
      unwrap(
        api.DELETE("/api/tasks/{task_id}", {
          params: { path: { task_id: "t1" } },
        }),
        () => "queued" as never,
      );
    beforeEach(() =>
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden"),
    );
    afterEach(() => vi.restoreAllMocks());

    it("goes out at once and leaves nothing behind", async () => {
      answers.mockReturnValue(204);
      await remove();
      expect(asked).toEqual(["DELETE /api/tasks/t1"]);
      expect(waiting()).toBe(0);
    });

    it("is kept when the backend is down (500 from the proxy)", async () => {
      answers.mockReturnValue(500);
      await expect(remove()).resolves.toBe("queued");
      expect(waiting()).toBe(1);
    });

    it("takes its turn behind a create that still waits", async () => {
      onlineManager.setOnline(false);
      await addIdea("one");
      onlineManager.setOnline(true);
      await remove();
      expect(asked).toEqual(["POST /api/ideas", "DELETE /api/tasks/t1"]);
    });
  });
});

describe("a change the server refuses", () => {
  it("keeps the words that were typed, not the ids and settings", () => {
    const body = {
      id: "0a1b",
      space_ids: ["5c6d"],
      full_name: "Sami Example",
      contacts: [{ kind: "email", label: "work", value: "sami@example.com" }],
      priority: "high",
    };
    expect(typedText(JSON.stringify(body))).toBe(
      "Sami Example, work, sami@example.com",
    );
    expect(typedText(null)).toBe("");
  });
});

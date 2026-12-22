import { onlineManager } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: async (k: string) => disk.get(k),
  set: async (k: string, v: unknown) => void disk.set(k, v),
  update: async (k: string, f: (v: unknown) => unknown) =>
    void disk.set(k, f(disk.get(k))),
}));

const deleteTask = async () => {
  const { api } = await import("@/lib/api");
  return api.DELETE("/api/tasks/{task_id}", {
    params: { path: { task_id: "t1" } },
    keepalive: true,
  });
};

beforeEach(() => {
  vi.resetModules();
  disk.clear();
  localStorage.clear();
  onlineManager.setOnline(true);
});
afterEach(() => vi.unstubAllGlobals());

it("a delete cut off by a reload is noted at once and sent by the next start", async () => {
  // The page dies: the request never gets an answer.
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const { setLeaving, notedDeletes } = await import("./leaving");
  setLeaving(true);
  void deleteTask();
  await vi.waitFor(() => expect(notedDeletes()).toEqual(["/api/tasks/t1"]));

  // Next start: a new page, whatever IndexedDB had time to store.
  vi.resetModules();
  disk.clear();
  const outbox = await import("./outbox");
  await outbox.loadOutbox();
  expect(outbox.waiting()).toBe(1);
  expect(disk.get("organizy:outbox")).toMatchObject([
    { method: "DELETE", path: "/api/tasks/t1", attempted: true },
  ]);
  expect(localStorage.length).toBe(0);
});

it("an answered delete leaves nothing behind", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
  const { setLeaving, notedDeletes } = await import("./leaving");
  setLeaving(true);
  await deleteTask();
  expect(notedDeletes()).toEqual([]);
});

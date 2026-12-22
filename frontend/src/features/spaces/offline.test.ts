import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";

import { localTask, showNewTask } from "@/features/tasks/offline";
import type { Space, Task } from "@/lib/api";
import { qk } from "@/lib/query";

import {
  localSpace,
  nameTaken,
  showActiveSpace,
  showNewSpace,
} from "./offline";

let client: QueryClient;
const names = (archived: boolean) =>
  client.getQueryData<Space[]>(qk.spaces(archived))?.map((s) => s.name);
const space = (id: string, name: string, position: number): Space => ({
  ...localSpace(id, { name, color: "teal", icon: "🎯" }),
  position,
});

beforeEach(() => {
  client = new QueryClient();
  const list = [space("a", "Club", 0), space("c", "Career", 2)];
  client.setQueryData(qk.spaces(false), list);
  client.setQueryData(qk.spaces(true), [...list, space("b", "Studies", 1)]);
});

describe("spaces offline", () => {
  it("a new space is listed, and its empty page takes new tasks", () => {
    showNewSpace(client, space("n", "Garden", 9));
    expect(names(false)).toEqual(["Club", "Career", "Garden"]);
    const board = () =>
      client.getQueryData<Task[]>(qk.tasks({ space_id: "n" }));
    expect(board()).toEqual([]);
    showNewTask(client, localTask("t1", { space_id: "n", title: "Dig" }));
    expect(board()?.map((t) => t.title)).toEqual(["Dig"]);
  });

  it("an unarchived space comes back to its place, once", () => {
    showActiveSpace(client, "b");
    showActiveSpace(client, "b");
    expect(names(false)).toEqual(["Club", "Studies", "Career"]);
  });

  it("knows a used name, ignoring case and itself", () => {
    const rows = client.getQueryData<Space[]>(qk.spaces(true));
    expect(nameTaken(rows, " studies ")).toBe(true);
    expect(nameTaken(rows, "Studies", "b")).toBe(false);
    expect(nameTaken(rows, "Garden")).toBe(false);
  });
});

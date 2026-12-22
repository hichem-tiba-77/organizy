import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";

import { qk } from "@/lib/query";

import { searchSaved } from "./saved-search";

it("finds saved tasks, people and spaces offline, each once, ignoring accents", () => {
  const qc = new QueryClient();
  const task = { id: "t1", title: "Réviser le réseau", space_id: "s1" };
  qc.setQueryData(qk.tasks({ space_id: "s1" }), [task]);
  qc.setQueryData(qk.task("t1"), { ...task, steps: [] });
  qc.setQueryData(qk.spaces(true), [
    { id: "s1", name: "Reseaux", archived_at: null },
  ]);
  qc.setQueryData(qk.people({}), [
    { id: "p1", full_name: "Lina Demo", nickname: null, work: null },
  ]);
  const out = searchSaved(qc, "RESEAU");
  expect(out.tasks.map((t) => t.id)).toEqual(["t1"]);
  expect(out.spaces.map((s) => s.title)).toEqual(["Reseaux"]);
  expect(out.people).toEqual([]);
  expect(searchSaved(qc, "lin").people[0].title).toBe("Lina Demo");
});

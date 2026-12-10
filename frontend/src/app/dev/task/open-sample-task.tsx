"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { useTasks } from "@/features/tasks/api";

/** Opens the task with the most steps on its space board (keeps ?theme=). */
export function OpenSampleTask() {
  const router = useRouter();
  const params = useSearchParams();
  const { data, isError } = useTasks({});
  useEffect(() => {
    if (!data) return;
    const sample = [...data].sort((a, b) => b.steps_total - a.steps_total)[0];
    if (!sample) return;
    const next = new URLSearchParams(params.toString());
    next.set("task", sample.id);
    router.replace(`/spaces/${sample.space_id}?${next.toString()}`);
  }, [data, params, router]);
  return (
    <p className="p-6 text-meta text-muted-text">
      {isError
        ? "Couldn't load tasks (log in first)."
        : data?.length === 0
          ? "No tasks yet."
          : "Opening a task…"}
    </p>
  );
}

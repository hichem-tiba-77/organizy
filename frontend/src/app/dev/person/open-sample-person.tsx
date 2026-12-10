"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { usePeople } from "@/features/people/api";

/** Opens the (fake) person with the most details filled in (keeps ?theme=). */
export function OpenSamplePerson() {
  const router = useRouter();
  const params = useSearchParams();
  const { data, isError } = usePeople();
  useEffect(() => {
    if (!data) return;
    const score = (p: (typeof data)[number]) =>
      p.tags.length + (p.birthday ? 2 : 0) + (p.last_contacted ? 2 : 0);
    const sample = [...data].sort((a, b) => score(b) - score(a))[0];
    if (!sample) return;
    const q = params.toString();
    router.replace(`/people/${sample.id}${q ? `?${q}` : ""}`);
  }, [data, params, router]);
  return (
    <p className="p-6 text-meta text-muted-text">
      {isError
        ? "Couldn't load people (log in first)."
        : data?.length === 0
          ? "No people yet."
          : "Opening a person…"}
    </p>
  );
}

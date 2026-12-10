"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/**
 * Detail panels live in the URL (?task=<id>), so they can be linked to and the
 * Android back gesture closes them. Returns a function that opens one on the
 * current page.
 */
export function useOpenPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return useCallback(
    (key: "task", id: string) => {
      const next = new URLSearchParams(params.toString());
      next.set(key, id);
      router.push(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [router, pathname, params],
  );
}

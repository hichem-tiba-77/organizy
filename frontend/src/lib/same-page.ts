import { onlineManager } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

/**
 * Change only the query of the current page (open a panel, pick a filter).
 * The router asks the server for the page again; offline that fails and falls
 * back to a full reload, which closes toasts and flashes. The page itself
 * doesn't change, so offline only the address does (Next keeps its hooks in
 * step with history.pushState).
 */
export function useSamePage() {
  const router = useRouter();
  return useMemo(
    () => ({
      push: (href: string) =>
        onlineManager.isOnline()
          ? router.push(href, { scroll: false })
          : window.history.pushState(null, "", href),
      replace: (href: string) =>
        onlineManager.isOnline()
          ? router.replace(href, { scroll: false })
          : window.history.replaceState(null, "", href),
    }),
    [router],
  );
}

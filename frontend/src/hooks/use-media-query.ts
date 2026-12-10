import { useSyncExternalStore } from "react";

/** true when the media query matches; false on the server and first paint. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Desktop layout (sidebar, side panels) from 1024px; phone layout below. */
export const useIsDesktop = () => useMediaQuery("(min-width: 1024px)");

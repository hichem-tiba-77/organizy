import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False on the server and during hydration, true afterwards. A component that
 * shows cached query data at the top of a page uses it so its first client
 * render matches the server HTML: the shell outside the page's Suspense
 * boundary hydrates first and may have filled the cache already.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

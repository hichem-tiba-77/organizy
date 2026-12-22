// Registers public/sw.js (production only: in dev it would serve stale code)
// and asks it to store the main pages, so they open offline before a visit.
const PAGES = ["/", "/today", "/ideas", "/people", "/spaces"];

const supported = () =>
  process.env.NODE_ENV === "production" && "serviceWorker" in navigator;

/** Store the page being viewed, so it opens offline later (e.g. a person). */
export async function savePage(path: string) {
  if (!supported()) return;
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage({ type: "warm", pages: [path], assets: [] });
}

export async function startServiceWorker(spaceIds: string[]) {
  if (!supported()) return;
  try {
    await navigator.serviceWorker.register("/sw.js", {
      updateViaCache: "none",
    });
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage({
      type: "warm",
      pages: [...PAGES, ...spaceIds.map((id) => `/spaces/${id}`)],
      // Loaded before the worker took control (fonts, lazy chunks).
      assets: performance
        .getEntriesByType("resource")
        .map((e) => new URL(e.name))
        .filter((u) => u.origin === window.location.origin)
        .map((u) => u.pathname),
    });
  } catch {
    // No worker (blocked or unsupported): the app works, only not offline.
  }
}

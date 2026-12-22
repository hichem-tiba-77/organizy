// Registers public/sw.js (production only: in dev it would serve stale code)
// and asks it to store the main pages, so they open offline before a visit.
// "_": any person or space (pageKey in sw.js).
const PAGES = [
  "/",
  "/today",
  "/ideas",
  "/people",
  "/spaces",
  "/people/_",
  "/spaces/_",
];

const supported = () =>
  process.env.NODE_ENV === "production" && "serviceWorker" in navigator;

export async function startServiceWorker() {
  if (!supported()) return;
  try {
    await navigator.serviceWorker.register("/sw.js", {
      updateViaCache: "none",
    });
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage({
      type: "warm",
      pages: PAGES,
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

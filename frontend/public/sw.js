// Organizy service worker: lets the app OPEN without a network.
// It stores the app itself (page shells, JS, CSS, fonts, icons), never data:
// everything under /api is left alone. The data lives in IndexedDB, put there
// by the app (src/lib/persist.ts). Registered by src/lib/service-worker.ts.
//
//   /_next/static, /icons   cache first (their names change with their content)
//   pages                   network first; the stored copy after 3 s or on failure

const STATIC = "organizy-static-v1";
const PAGES = "organizy-pages-v2";
const OFFLINE_URL = "/offline.html";
const PAGE_WAIT_MS = 3000;
const NO_COPY_WAIT_MS = 10000;
const SIGN_IN_WAIT_MS = 30000;
const MAX_STATIC = 500;
const MAX_PAGES = 150;

/**
 * One copy serves every person and every space: the page reads its id from the
 * address (lib/route-id.ts), so any of them opens, even one just made offline.
 */
const pageKey = (path) => path.replace(/^\/(people|spaces)\/[^/]+$/, "/$1/_");

const isStatic = (path) =>
  path.startsWith("/_next/static/") ||
  path.startsWith("/icons/") ||
  /^\/(icon\.svg|favicon\.ico|apple-icon\.png|manifest\.webmanifest)$/.test(
    path,
  );

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("organizy-") && name !== STATIC && name !== PAGES)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

/** Storing is a bonus: a full disk must never break the online app. */
const store = (cache, key, response) =>
  cache.put(key, response).catch(() => {});

/** Oldest entries go first (keys() is in insertion order). */
async function trim(cache, max) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max)))
    if (new URL(key.url).pathname !== OFFLINE_URL) await cache.delete(key);
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await store(cache, request, response.clone());
  return response;
}

/** A page worth storing: a real answer, not the redirect to /login. */
const storable = (response) =>
  response.ok && !response.redirected && response.type === "basic";

/** Resolves to `value()` after `ms`: a powered-off server never answers. */
const after = (ms, value) =>
  new Promise((resolve) => setTimeout(() => resolve(value()), ms));

/** The banner's "Log in": the next page must come from the network. */
let signingIn = false;

async function networkFirst(event, key, fallback, wait = PAGE_WAIT_MS) {
  const cache = await caches.open(PAGES);
  const network = fetch(event.request).then(async (response) => {
    // A proxy answering for a server that is down: same as no answer.
    if ([502, 503, 504].includes(response.status)) throw new Error("down");
    if (storable(response)) {
      await cache.delete(key); // re-insert last: trim() drops the oldest
      await store(cache, key, response.clone());
    }
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  const stored = await cache.match(key);
  if (stored)
    return Promise.race([
      network.catch(() => stored),
      after(wait, () => stored),
    ]);
  return Promise.race([
    network.catch(fallback),
    after(NO_COPY_WAIT_MS, fallback),
  ]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (isStatic(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === "navigate" && url.pathname !== "/login") {
    // The query (?task=...) is read in the browser: one copy per path is enough.
    const wait = signingIn ? SIGN_IN_WAIT_MS : PAGE_WAIT_MS;
    signingIn = false;
    event.respondWith(
      networkFirst(
        event,
        pageKey(url.pathname),
        () => caches.match(OFFLINE_URL),
        wait,
      ),
    );
  } else if (url.searchParams.has("_rsc")) {
    // Next's data for a link click. The URL's _rsc hash covers its headers.
    // No copy: the error makes Next open the page itself, and its HTML may be
    // stored (the navigation above).
    event.respondWith(networkFirst(event, request.url, () => Response.error()));
  }
  // Everything else (/api, /health): straight to the network.
});

/** Store pages before they are visited, with the JS and CSS they name. */
async function warm(pages, assets) {
  const statics = await caches.open(STATIC);
  const stored = await caches.open(PAGES);
  const wanted = new Set(assets);
  for (const path of pages) {
    const response = await fetch(path, { headers: { Accept: "text/html" } });
    if (!storable(response)) continue;
    const html = await response.clone().text();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\\\s?<>]+/g))
      wanted.add(m[0]);
    await stored.delete(path);
    await store(stored, path, response);
  }
  for (const path of wanted) {
    if (!isStatic(path) || (await statics.match(path))) continue;
    const response = await fetch(path).catch(() => null);
    if (response?.ok) await store(statics, path, response);
  }
  await trim(statics, MAX_STATIC);
  await trim(stored, MAX_PAGES);
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "sign-in") signingIn = true;
  if (event.data?.type !== "warm") return;
  event.waitUntil(warm(event.data.pages, event.data.assets).catch(() => {}));
});

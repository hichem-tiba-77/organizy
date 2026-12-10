// Recently viewed items (decision 30): per device, in localStorage. Not auth
// data, so it doesn't break the no-token-in-localStorage rule.
import { useEffect, useSyncExternalStore } from "react";

export type RecentItem = {
  type: "task" | "person" | "space" | "idea" | "event";
  id: string;
  title: string;
  href: string;
};

const KEY = "organizy:recent";
const MAX = 8;
const EVENT = "organizy:recent-changed";

/** Newest first, no duplicates (same type and id), at most `max`. */
export function pushRecent(
  list: RecentItem[],
  item: RecentItem,
  max = MAX,
): RecentItem[] {
  return [
    item,
    ...list.filter((i) => !(i.type === item.type && i.id === item.id)),
  ].slice(0, max);
}

const TYPES = new Set<string>(["task", "person", "space", "idea", "event"]);

/** Stored data may be from an older version or edited by hand: keep what's valid. */
export function sanitizeRecent(value: unknown): RecentItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (i): i is RecentItem =>
      !!i &&
      typeof i === "object" &&
      TYPES.has(i.type) &&
      typeof i.id === "string" &&
      typeof i.title === "string" &&
      typeof i.href === "string" &&
      i.href.startsWith("/"),
  );
}

/** On logout: the list holds names of real people (SPEC privacy). */
export function clearRecent() {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

let cache: { raw: string | null; list: RecentItem[] } = { raw: null, list: [] };

function read(): RecentItem[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.list;
  }
  if (raw === cache.raw) return cache.list; // same array: stable for React
  let list: RecentItem[] = [];
  try {
    list = sanitizeRecent(raw ? JSON.parse(raw) : []);
  } catch {
    list = [];
  }
  cache = { raw, list };
  return list;
}

export function rememberRecent(item: RecentItem) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pushRecent(read(), item)));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Storage full or blocked: recent items are a nicety.
  }
}

/** Drop an item that no longer exists (deleted elsewhere). */
export function forgetRecent(type: RecentItem["type"], id: string) {
  const list = read();
  const next = list.filter((i) => !(i.type === type && i.id === id));
  if (next.length === list.length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const EMPTY: RecentItem[] = [];

/** A page found its item gone (deleted elsewhere): drop it from Recent. */
export function useForgetIfMissing(
  type: RecentItem["type"],
  id: string | null,
  missing: boolean,
) {
  useEffect(() => {
    if (missing && id) forgetRecent(type, id);
  }, [type, id, missing]);
}

/** Remember what's on screen once it has loaded (and again if its title changes). */
export function useRememberRecent(item: RecentItem | null) {
  const type = item?.type;
  const id = item?.id;
  const title = item?.title;
  const href = item?.href;
  useEffect(() => {
    if (type && id && title && href) rememberRecent({ type, id, title, href });
  }, [type, id, title, href]);
}

export function useRecent(): RecentItem[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

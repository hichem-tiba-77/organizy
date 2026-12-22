// Deletes sent as the page goes away (its Undo window cut short by a reload or
// by closing the app). Storing them in IndexedDB takes longer than a dying page
// has, so they are first noted in localStorage, which is written at once. The
// next start sends what is still noted (lib/outbox). Only the address of the
// deleted item is kept, and only until the server or the outbox has it.
const KEY = "organizy.leaving";

let leaving = false;
export const setLeaving = (on: boolean) => {
  leaving = on;
};

/** On a reload "pagehide" comes before the page counts as hidden. */
export const isLeaving = () => leaving || document.visibilityState === "hidden";

function read(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list)
      ? list.filter((p): p is string => typeof p === "string")
      : [];
  } catch {
    return [];
  }
}
function write(paths: string[]) {
  try {
    if (paths.length > 0) localStorage.setItem(KEY, JSON.stringify(paths));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the request itself is the only chance.
  }
}

export const noteDelete = (path: string) =>
  write([...new Set([...read(), path])]);
export const forgetDelete = (path: string) =>
  write(read().filter((p) => p !== path));
export const notedDeletes = read;
export const clearNotedDeletes = () => write([]);

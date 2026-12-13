// Quick add remembers, per device, the last space a task went to and whether
// the sheet stays open for the next one. Not personal data.
const SPACE = "organizy.quick-add.space";
const KEEP_OPEN = "organizy.quick-add.keep-open";

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: these are niceties.
  }
}

/** The last space a task was added to, if it still exists. */
export function lastSpace(existing: { id: string }[]): string | null {
  const id = get(SPACE);
  return id && existing.some((s) => s.id === id) ? id : null;
}

export const rememberSpace = (id: string) => set(SPACE, id);

export const keepOpen = () => get(KEEP_OPEN) === "1";

export const rememberKeepOpen = (on: boolean) => set(KEEP_OPEN, on ? "1" : "0");

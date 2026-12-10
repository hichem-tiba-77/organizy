// Desktop keyboard shortcuts (PROPOSAL "Shortcuts"). Pure, so it is tested.
export type ShortcutAction =
  "palette" | "search" | "new-task" | "help" | { go: string } | null;

type KeyLike = Pick<
  KeyboardEvent,
  | "key"
  | "code"
  | "ctrlKey"
  | "metaKey"
  | "altKey"
  | "shiftKey"
  | "repeat"
  | "isComposing"
>;

export const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: "Ctrl K", label: "Search or add anything" },
  { keys: "/", label: "Search" },
  { keys: "N", label: "New task" },
  { keys: "H", label: "Go to Home" },
  { keys: "T", label: "Go to Today" },
  { keys: "P", label: "Go to People" },
  { keys: "I", label: "Go to Ideas" },
  { keys: "?", label: "Show these shortcuts" },
];

const GO: Record<string, string> = {
  h: "/",
  t: "/today",
  p: "/people",
  i: "/ideas",
};

/**
 * What a key press does; `typing` = focus is in a text field. "palette"
 * (Ctrl/Cmd+K) toggles from anywhere; "search" (/) only opens, like the
 * other single keys.
 */
export function shortcutFor(e: KeyLike, typing: boolean): ShortcutAction {
  if (e.isComposing || e.repeat) return null;
  const key = e.key.toLowerCase();
  // e.code: the K key on any layout (e.g. Arabic gives key "ن").
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    (key === "k" || e.code === "KeyK")
  )
    return "palette";
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === "?") return "help";
  if (key === "/") return "search";
  if (key === "n") return "new-task";
  if (GO[key]) return { go: GO[key] };
  return null;
}

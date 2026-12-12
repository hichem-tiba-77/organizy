/**
 * For Radix's onInteractOutside: a tap on a toast (its Undo) must not count
 * as "outside" and close the sheet or dialog under it.
 */
export function ignoreToasts(e: {
  target: EventTarget | null;
  preventDefault: () => void;
}) {
  if ((e.target as Element | null)?.closest?.("[data-sonner-toaster]")) {
    e.preventDefault();
  }
}

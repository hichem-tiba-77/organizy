// How many bottom sheets are open, so toasts can move out of their way:
// a toast at the bottom would sit on the sheet's chips and buttons.
import { useEffect, useSyncExternalStore } from "react";

let open = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Count this sheet as open while `isOpen` holds. */
export function useSheetOpen(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    open += 1;
    emit();
    return () => {
      open -= 1;
      emit();
    };
  }, [isOpen]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while at least one bottom sheet is open. */
export function useAnySheetOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open > 0,
    () => false,
  );
}

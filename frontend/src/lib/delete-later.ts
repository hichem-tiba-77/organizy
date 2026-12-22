// Decision 27: delete with Undo. The item disappears from every view at once
// (lib/hidden), a toast offers Undo, and the DELETE is sent ~5 s later
// (lib/deferred), or right away if the app goes to the background.
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiError } from "@/lib/api";
import { deferredDeletes } from "@/lib/deferred";
import { hideId, unhideId } from "@/lib/hidden";

export function deleteLater({
  queryClient,
  id,
  what,
  send,
  refresh,
  onSent,
  onHide,
}: {
  queryClient: QueryClient;
  id: string;
  /** "task", "event": used in the toasts. */
  what: string;
  /** The DELETE request (sent with keepalive: it may run as the tab closes). */
  send: () => Promise<unknown>;
  /** Refetch the views the item lives in. */
  refresh: () => void;
  /** After the server deleted it (or it was already gone). */
  onSent?: () => void;
  /** When it leaves the screen (e.g. drop it from Recent). */
  onHide?: () => void;
}) {
  const key = `${what}:${id}`;
  const toastId = `deleted-${key}`;
  hideId(queryClient, id);
  onHide?.();
  deferredDeletes.schedule(key, () => {
    toast.dismiss(toastId); // Undo is no longer possible
    send()
      .then(onSent, (e: unknown) => {
        if (e instanceof ApiError && e.status === 404) return onSent?.();
        toast.error(
          `Couldn’t delete the ${what}: ${e instanceof Error ? e.message : "try again"}`,
        );
      })
      .finally(() => {
        unhideId(queryClient, id);
        refresh();
      });
  });
  // Neutral, not a success check: something was removed.
  toast(`${what[0].toUpperCase()}${what.slice(1)} deleted`, {
    id: toastId,
    action: {
      label: "Undo",
      onClick: () => {
        if (!deferredDeletes.cancel(key)) {
          toast.error("Already deleted");
          return;
        }
        unhideId(queryClient, id, true);
        refresh();
      },
    },
  });
}

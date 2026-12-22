"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";

import { onSynced } from "@/lib/outbox";

import { changes } from "./offline-banner";

/** After a sync: refresh every view with the server's version, and say so. */
export function OutboxSync() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onSynced(({ sent, refused }) => {
        void queryClient.invalidateQueries();
        if (sent > 0) toast.success(`Synced ${changes(sent)}`);
        if (refused.length > 0)
          toast.error(`${changes(refused.length)} couldn’t be saved`, {
            description: refused.join("\n"),
            descriptionClassName: "whitespace-pre-line break-words select-text",
            // Stays until closed: it holds what was typed.
            duration: Infinity,
            closeButton: true,
          });
      }),
    [queryClient],
  );
  return null;
}

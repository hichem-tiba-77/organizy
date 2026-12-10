import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import { qk } from "@/lib/query";

function invalidateAgenda(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of [qk.agendaAll, qk.overviewAll, qk.dashboardAll]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

/** Pin a task or a step to a day (Today's list). 409 = already pinned that day. */
export function useCreatePin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      date: string;
      task_id?: string | null;
      step_id?: string | null;
    }) => unwrap(api.POST("/api/pins", { body })),
    // The caller explains a 409 ("Already on Today") itself.
    meta: { silent: true },
    onSettled: () => invalidateAgenda(queryClient),
  });
}

export function useDeletePin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pinId: string) =>
      unwrap(
        api.DELETE("/api/pins/{pin_id}", {
          params: { path: { pin_id: pinId } },
        }),
      ),
    onSettled: () => invalidateAgenda(queryClient),
  });
}

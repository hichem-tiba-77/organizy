import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, unwrap } from "@/lib/api";
import { qk } from "@/lib/query";

export function useCreateIdea() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { text: string; space_id?: string | null }) =>
      unwrap(api.POST("/api/ideas", { body })),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.ideasAll });
      void queryClient.invalidateQueries({ queryKey: qk.spaceAll });
    },
  });
}

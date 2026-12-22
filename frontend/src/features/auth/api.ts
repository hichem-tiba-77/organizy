import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { api, unwrap } from "@/lib/api";
import { sendFirst } from "@/lib/connection";
import { clearOutbox } from "@/lib/outbox";
import { clearSavedData } from "@/lib/persist";
import { clearRecent } from "@/lib/recent";

export function useLogin() {
  return useMutation({
    mutationFn: (password: string) =>
      unwrap(api.POST("/api/auth/login", { body: { password } })),
    // Changes that waited for a login.
    onSuccess: () => sendFirst(),
    // The login form shows its own messages (wrong password, rate limit).
    meta: { silent: true },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => unwrap(api.POST("/api/auth/logout")),
    onSettled: () => {
      void clearSavedData(queryClient);
      void clearOutbox();
      clearRecent(); // it holds people's names
      router.replace("/login");
    },
  });
}

"use client";

import { UNDO_MS } from "@/lib/deferred";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect, useState } from "react";

import { ThemeProvider } from "@/components/theme";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIsDesktop } from "@/hooks/use-media-query";
import { useAnySheetOpen } from "@/lib/open-sheets";
import { sendFirst, watchConnection } from "@/lib/connection";
import { persistOptions } from "@/lib/persist";
import { makeQueryClient } from "@/lib/query";

/**
 * Android snackbar position: bottom, clear of the bottom nav on phone. While
 * a bottom sheet is open, toasts go to the top so they don't cover its chips
 * and buttons (the sheet stops at 80% of the screen height).
 */
function AppToaster() {
  const sheetOpen = useAnySheetOpen();
  const isDesktop = useIsDesktop();
  return (
    <Toaster
      duration={UNDO_MS}
      position={sheetOpen && !isDesktop ? "top-center" : "bottom-center"}
      offset={{ bottom: 24 }}
      mobileOffset={{
        top: "calc(12px + env(safe-area-inset-top))",
        bottom: "calc(88px + env(safe-area-inset-bottom))",
      }}
    />
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  useEffect(watchConnection, []);
  return (
    <ThemeProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={persistOptions}
        // The saved copy may miss the last second before a reload: show it,
        // but always ask the server again, however recent it looks.
        onSuccess={async () => {
          await queryClient.invalidateQueries({ refetchType: "none" });
          await sendFirst();
        }}
      >
        <TooltipProvider delayDuration={400}>
          {children}
          <AppToaster />
        </TooltipProvider>
      </PersistQueryClientProvider>
    </ThemeProvider>
  );
}

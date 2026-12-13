"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { ThemeProvider } from "@/components/theme";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useIsDesktop } from "@/hooks/use-media-query";
import { useAnySheetOpen } from "@/lib/open-sheets";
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
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={400}>
          {children}
          <AppToaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

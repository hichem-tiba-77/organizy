"use client";

import { LogOut, Settings } from "lucide-react";
import { useState } from "react";

import { ResponsiveDialog } from "@/components/responsive-dialog";
import { ThemeSwitch } from "@/components/theme";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/features/auth/api";
import { useOnline } from "@/lib/connection";

/**
 * Phone: theme and Log out live in the desktop sidebar, which phones don't
 * show. This button (in the Home header) opens them in a sheet.
 */
export function SettingsButton() {
  const [open, setOpen] = useState(false);
  const logout = useLogout();
  const online = useOnline();
  return (
    <>
      <Button
        variant="ghost"
        size="icon-lg"
        aria-label="Settings"
        className="text-muted-text lg:hidden"
        onClick={() => setOpen(true)}
      >
        <Settings />
      </Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title="Settings">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <span className="text-meta font-medium text-muted-text">Theme</span>
            <ThemeSwitch withLabels className="flex w-full" />
          </div>
          <Button
            variant="secondary"
            size="lg"
            disabled={logout.isPending || !online}
            onClick={() => logout.mutate()}
          >
            <LogOut /> {online ? "Log out" : "Log out (needs a connection)"}
          </Button>
        </div>
      </ResponsiveDialog>
    </>
  );
}

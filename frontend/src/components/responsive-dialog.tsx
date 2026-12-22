"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useBackToClose } from "@/lib/back-to-close";
import { ignoreToasts } from "@/lib/ignore-toasts";
import { useReturnFocus } from "@/lib/return-focus";
import { useSheetOpen } from "@/lib/open-sheets";
import { cn } from "@/lib/utils";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsDesktop } from "@/hooks/use-media-query";

/** A centred dialog on desktop, a bottom sheet on phone (no modals on Android). */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  guard = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  /**
   * For forms: once something was typed, a tap outside, Escape or Back asks
   * before throwing it away. The form's own buttons close as always.
   */
  guard?: boolean;
}) {
  const isDesktop = useIsDesktop();
  const [typed, setTyped] = useState(false);
  const [asking, setAsking] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setTyped(false);
    setAsking(false);
  }
  const guarded = guard && typed;
  const { remember, onCloseAutoFocus } = useReturnFocus();
  const request = (next: boolean) => {
    if (!next && guarded && !asking) setAsking(true);
    else onOpenChange(next);
  };
  const outside = (e: Event) => {
    ignoreToasts(e);
    if (e.defaultPrevented || !guarded) return;
    e.preventDefault();
    setAsking(true);
  };
  // Phone only: on desktop, Escape already closes it (and would close the
  // sheet too when it was meant for a menu inside it).
  // While asking, another Back means "yes, discard".
  useBackToClose(open && !isDesktop && !asking, () => request(false));
  useBackToClose(open && !isDesktop && asking, () => onOpenChange(false));
  // Toasts move to the top while this sheet covers the bottom.
  useSheetOpen(open && !isDesktop);
  const ask = asking && (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-2 border-t border-subtle bg-surface-sunken px-4 py-3 pb-safe lg:rounded-lg lg:border lg:pb-3"
    >
      <p className="min-w-40 flex-1 text-meta font-medium">
        Close without saving?
      </p>
      <Button
        type="button"
        variant="ghost"
        className="text-danger-soft-fg"
        onClick={() => onOpenChange(false)}
      >
        Discard
      </Button>
      <Button type="button" autoFocus onClick={() => setAsking(false)}>
        Keep editing
      </Button>
    </div>
  );
  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={request}>
        <DialogContent
          className={cn("sm:max-w-md", className)}
          onOpenAutoFocus={remember}
          onCloseAutoFocus={onCloseAutoFocus}
          onInteractOutside={outside}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={cn(!description && "sr-only")}>
              {description ?? title}
            </DialogDescription>
          </DialogHeader>
          {/* min-w-0: a horizontally scrolling child must not widen the dialog grid. */}
          <div className="min-w-0" onInput={() => setTyped(true)}>
            {children}
          </div>
          {ask}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer
      open={open}
      onOpenChange={request}
      repositionInputs={false}
      // A drag can't be asked about half way: with text typed it stays put.
      dismissible={!guarded}
    >
      <DrawerContent
        className={className}
        onOpenAutoFocus={remember}
        onCloseAutoFocus={onCloseAutoFocus}
        onInteractOutside={outside}
        // Not dismissible while guarded, so Escape needs its own question.
        onEscapeKeyDown={(e) => {
          if (!guarded) return;
          e.preventDefault();
          setAsking(true);
        }}
      >
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-section">{title}</DrawerTitle>
          <DrawerDescription className={cn(!description && "sr-only")}>
            {description ?? title}
          </DrawerDescription>
        </DrawerHeader>
        <div
          className="overflow-y-auto px-4 pb-4"
          onInput={() => setTyped(true)}
        >
          {children}
        </div>
        {ask}
      </DrawerContent>
    </Drawer>
  );
}

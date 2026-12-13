"use client";

import { useBackToClose } from "@/lib/back-to-close";
import { ignoreToasts } from "@/lib/ignore-toasts";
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const isDesktop = useIsDesktop();
  // Phone only: on desktop, Escape already closes it (and would close the
  // sheet too when it was meant for a menu inside it).
  useBackToClose(open && !isDesktop, () => onOpenChange(false));
  // Toasts move to the top while this sheet covers the bottom.
  useSheetOpen(open && !isDesktop);
  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn("sm:max-w-md", className)}
          onInteractOutside={ignoreToasts}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className={cn(!description && "sr-only")}>
              {description ?? title}
            </DialogDescription>
          </DialogHeader>
          {/* min-w-0: a horizontally scrolling child must not widen the dialog grid. */}
          <div className="min-w-0">{children}</div>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <DrawerContent className={className} onInteractOutside={ignoreToasts}>
        <DrawerHeader className="text-left">
          <DrawerTitle className="text-section">{title}</DrawerTitle>
          <DrawerDescription className={cn(!description && "sr-only")}>
            {description ?? title}
          </DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-4 pb-4">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}

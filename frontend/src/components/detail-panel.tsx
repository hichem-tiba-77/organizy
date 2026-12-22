"use client";

import { Drawer as DrawerPrimitive } from "vaul";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsDesktop } from "@/hooks/use-media-query";
import { ignoreToasts } from "@/lib/ignore-toasts";
import { useReturnFocus } from "@/lib/return-focus";
import { cn } from "@/lib/utils";

/** Focus the panel itself on open (not its first button, which would show a ring). */
function focusPanel(e: Event) {
  e.preventDefault();
  (e.currentTarget as HTMLElement | null)?.focus();
}

/**
 * Details without leaving the page: a right-side sheet on desktop (the board
 * stays visible) and a tall bottom sheet on phone. The phone sheet only drags
 * from its handle, so scrolling and dragging steps inside it never close it.
 * The open state lives in the URL, so Back (and the Android gesture) closes it.
 */
export function DetailPanel({
  open,
  onOpenChange,
  title,
  header,
  footer,
  children,
  style,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible name (the visible title is editable, so it can't be the label). */
  title: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
  /** Screen-reader description of what the panel is for. */
  description: string;
}) {
  const isDesktop = useIsDesktop();
  const { remember, onCloseAutoFocus } = useReturnFocus();
  const body = (
    <>
      {header && (
        <div className="shrink-0 px-4 pt-3 lg:px-6 lg:pt-5">{header}</div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 lg:px-6">
        {children}
      </div>
      {footer && (
        <div className="shrink-0 border-t border-subtle bg-surface px-2 pb-safe lg:px-4">
          {footer}
        </div>
      )}
    </>
  );

  if (isDesktop) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          style={style}
          onInteractOutside={ignoreToasts}
          onOpenAutoFocus={(e) => {
            remember();
            focusPanel(e);
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          className="w-full gap-0 border-subtle bg-surface p-0 shadow-panel outline-none data-[side=right]:sm:max-w-[480px]"
          // A light veil without blur: the board behind stays readable.
          overlayClassName="bg-overlay/40 backdrop-blur-none supports-backdrop-filter:backdrop-blur-none"
        >
          <SheetTitle className="sr-only">{title}</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
          {body}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <DrawerPrimitive.Root
      open={open}
      onOpenChange={onOpenChange}
      handleOnly
      repositionInputs={false}
    >
      <DrawerPrimitive.Portal>
        <DrawerPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <DrawerPrimitive.Content
          style={style}
          onInteractOutside={ignoreToasts}
          onOpenAutoFocus={(e) => {
            remember();
            focusPanel(e);
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex h-[92dvh] flex-col rounded-t-2xl border-t border-subtle bg-surface text-text shadow-panel outline-none",
          )}
        >
          <DrawerPrimitive.Handle
            aria-label="Drag down to close"
            className="mx-auto mt-2 mb-1 h-1.5! w-12! shrink-0 rounded-full! bg-strong! opacity-100!"
          />
          <DrawerPrimitive.Title className="sr-only">
            {title}
          </DrawerPrimitive.Title>
          <DrawerPrimitive.Description className="sr-only">
            {description}
          </DrawerPrimitive.Description>
          {body}
        </DrawerPrimitive.Content>
      </DrawerPrimitive.Portal>
    </DrawerPrimitive.Root>
  );
}

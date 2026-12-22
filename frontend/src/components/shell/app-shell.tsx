"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

import { CommandPalette } from "@/features/palette/command-palette";
import { TaskPanelHost } from "@/features/tasks/panel/task-panel";

import { useSamePage } from "@/lib/same-page";
import { UNAUTHORIZED_EVENT } from "@/lib/api";
import { clearSavedData } from "@/lib/persist";
import { shortcutFor } from "@/lib/shortcuts";

import { BottomNav } from "./bottom-nav";
import { OfflineBanner } from "./offline-banner";
import { OutboxSync } from "./outbox-sync";
import { QuickAdd } from "./quick-add";
import { ShellProvider, useShell } from "./shell-context";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Sidebar } from "./sidebar";
import { useOfflineCopy } from "./use-offline-copy";

/** Any 401 from the API (expired or revoked session) sends the app to /login. */
function useRedirectOnUnauthorized() {
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    const onUnauthorized = () => {
      void clearSavedData(queryClient);
      // Keep the query string: open panels live there (?task=...).
      const here = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(here)}`);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [router, queryClient]);
}

const NOT_TEXT = new Set([
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "range",
  "color",
  "file",
]);

/** Focus is in a field that takes text (checkboxes and buttons don't). */
function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || ["TEXTAREA", "SELECT"].includes(el.tagName))
    return true;
  return el.tagName === "INPUT" && !NOT_TEXT.has((el as HTMLInputElement).type);
}

/** A dialog, menu or list is open: single keys belong to it. */
const OVERLAY = "[role=dialog],[role=alertdialog],[role=menu],[role=listbox]";

/** Desktop keyboard shortcuts (lib/shortcuts): palette, quick add, go to, help. */
function useShortcuts() {
  const router = useRouter();
  const { openQuickAdd, openPalette, closePalette, palette, setHelpOpen } =
    useShell();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = shortcutFor(e, isTyping(e.target));
      if (!action) return;
      // A menu's type-to-find already used the key (Ctrl/Cmd+K always wins).
      if (e.defaultPrevented && action !== "palette") return;
      // Ctrl/Cmd+K toggles the palette, which may open over a panel (search
      // from anywhere); the other shortcuts wait until no dialog is open.
      if (action === "palette") {
        e.preventDefault();
        if (palette.open) closePalette();
        else openPalette();
        return;
      }
      if (document.querySelector(OVERLAY)) return;
      e.preventDefault();
      if (action === "search") openPalette();
      else if (action === "new-task") openQuickAdd();
      else if (action === "help") setHelpOpen(true);
      else router.push(action.go);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    router,
    openQuickAdd,
    openPalette,
    closePalette,
    palette.open,
    setHelpOpen,
  ]);
}

/**
 * App shortcut "Quick add" (manifest): /?add=task opens the add sheet, then
 * the URL is tidied so Back or a reload doesn't open it again. /ideas handles
 * its own ?add=idea (it focuses the capture box).
 */
function AddFromUrl() {
  const params = useSearchParams();
  const pathname = usePathname();
  const samePage = useSamePage();
  const { openQuickAdd } = useShell();
  const add = params.get("add");
  useEffect(() => {
    if (pathname === "/ideas" || (add !== "task" && add !== "idea")) return;
    openQuickAdd(add);
    const next = new URLSearchParams(params.toString());
    next.delete("add");
    const query = next.toString();
    samePage.replace(query ? `${pathname}?${query}` : pathname);
    // Only when ?add= appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [add]);
  return null;
}

function ShellChrome({ children }: { children: React.ReactNode }) {
  useRedirectOnUnauthorized();
  useShortcuts();
  useOfflineCopy();
  return (
    <>
      <a
        href="#main"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-lg bg-primary px-4 py-3 text-meta font-semibold text-primary-fg focus:translate-y-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        Skip to content
      </a>
      <Sidebar />
      <main
        id="main"
        tabIndex={-1}
        className="flex min-h-dvh flex-col pt-safe pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none lg:pb-0 lg:pl-64"
      >
        <OfflineBanner />
        {children}
      </main>
      <BottomNav />
      <QuickAdd />
      <OutboxSync />
      <CommandPalette />
      <ShortcutsDialog />
      {/* Reads ?task= from the URL; Suspense keeps static pages prerenderable. */}
      <Suspense fallback={null}>
        <TaskPanelHost />
        <AddFromUrl />
      </Suspense>
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ShellProvider>
      <ShellChrome>{children}</ShellChrome>
    </ShellProvider>
  );
}

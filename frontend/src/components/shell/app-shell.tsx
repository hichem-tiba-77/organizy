"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";

import { TaskPanelHost } from "@/features/tasks/panel/task-panel";

import { UNAUTHORIZED_EVENT } from "@/lib/api";

import { BottomNav } from "./bottom-nav";
import { QuickAdd } from "./quick-add";
import { ShellProvider, useShell } from "./shell-context";
import { Sidebar } from "./sidebar";

/** Any 401 from the API (expired or revoked session) sends the app to /login. */
function useRedirectOnUnauthorized() {
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    const onUnauthorized = () => {
      queryClient.clear();
      // Keep the query string: open panels live there (?task=...).
      const here = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(here)}`);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [router, queryClient]);
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return (
    !!el &&
    (el.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))
  );
}

/** N opens quick add (the full shortcut set arrives with the command palette). */
function useQuickAddShortcut() {
  const { openQuickAdd } = useShell();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey)
        return;
      if (isTyping(e.target) || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      openQuickAdd();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openQuickAdd]);
}

function ShellChrome({ children }: { children: React.ReactNode }) {
  useRedirectOnUnauthorized();
  useQuickAddShortcut();
  return (
    <>
      <Sidebar />
      <main className="flex min-h-dvh flex-col pt-safe pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-64">
        {children}
      </main>
      <BottomNav />
      <QuickAdd />
      {/* Reads ?task= from the URL; Suspense keeps static pages prerenderable. */}
      <Suspense fallback={null}>
        <TaskPanelHost />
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

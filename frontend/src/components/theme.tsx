"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { useEffect, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

const noop = () => () => {};

/**
 * ?theme=light|dark pins the theme for one page load: the /dev/preview frames use
 * it so each phone frame shows its own theme. Read from window.location instead
 * of useSearchParams so the app root needs no Suspense boundary (which would make
 * every page render twice).
 */
function useForcedTheme(): "light" | "dark" | undefined {
  return useSyncExternalStore(
    noop,
    () => {
      const value = new URLSearchParams(window.location.search).get("theme");
      return value === "light" || value === "dark" ? value : undefined;
    },
    () => undefined,
  );
}

// Must match --bg in globals.css (browser UI colours need hex).
const STATUS_BAR = { light: "#faf9f7", dark: "#0e0c0b" };

/** Keeps the Android status bar in step with the theme picked in the app. */
function ThemeColorSync() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute("content", STATUS_BAR[resolvedTheme]);
    });
  }, [resolvedTheme]);
  return null;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const forced = useForcedTheme();
  return (
    <NextThemes
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      forcedTheme={forced}
    >
      <ThemeColorSync />
      {children}
    </NextThemes>
  );
}

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

/** Three-way switch: light / dark / follow the system (the default). */
export function ThemeSwitch({
  className,
  withLabels = false,
}: {
  className?: string;
  /** Show the words too (the phone settings sheet has the room). */
  withLabels?: boolean;
}) {
  const { theme, setTheme } = useTheme();
  // The stored theme is only known on the client; render neutral on the server.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cn("inline-flex rounded-lg bg-surface-sunken p-1", className)}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={withLabels ? undefined : label}
            onClick={() => setTheme(value)}
            className={cn(
              "rounded-md text-muted-text transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              withLabels
                ? "flex h-12 flex-1 items-center justify-center gap-2 text-meta font-medium lg:h-10"
                : "grid size-11 place-items-center lg:size-9",
              active && "bg-surface text-text shadow-card",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {withLabels && label}
          </button>
        );
      })}
    </div>
  );
}

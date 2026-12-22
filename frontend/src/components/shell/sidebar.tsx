"use client";

import { cn } from "@/lib/utils";
import { LogOut, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { SpaceIcon } from "@/components/space";
import { InlineError } from "@/components/states";
import { ThemeSwitch } from "@/components/theme";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLogout } from "@/features/auth/api";
import { useOnline } from "@/lib/connection";
import { useSpaces } from "@/features/spaces/api";
import { spaceStyle } from "@/lib/spaces";

import { AppMark } from "./app-mark";
import { isActive, NAV } from "./nav";
import { Kbd } from "@/components/kbd";
import { useShell } from "./shell-context";

const linkClass = (active: boolean) =>
  cn(
    "flex h-9 items-center gap-3 rounded-lg px-3 text-body font-medium text-muted-text transition-colors hover:bg-surface-sunken hover:text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    active && "bg-surface-sunken text-text",
  );

/** Desktop navigation (≥1024px): Home, Today, Ideas, People, then the spaces. */
export function Sidebar() {
  const pathname = usePathname();
  const { openQuickAdd, openPalette } = useShell();
  const spaces = useSpaces();
  const logout = useLogout();
  const online = useOnline();

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-subtle bg-bg lg:flex">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
        <AppMark className="size-8" />
        <span className="text-section font-semibold">Organizy</span>
      </div>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <Button
          variant="outline"
          className="w-full justify-start text-muted-text"
          onClick={() => openPalette()}
        >
          <Search /> Search
          <Kbd className="ml-auto">Ctrl K</Kbd>
        </Button>
        <Button className="w-full justify-start" onClick={() => openQuickAdd()}>
          <Plus /> Quick add
          <kbd className="ml-auto rounded bg-primary-fg/15 px-1.5 text-micro font-medium">
            N
          </kbd>
        </Button>
      </div>
      <nav aria-label="Main" className="flex flex-col gap-0.5 px-3">
        {[NAV.home, NAV.today, NAV.ideas, NAV.people].map(
          ({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(pathname, href) ? "page" : undefined}
              className={linkClass(isActive(pathname, href))}
            >
              <Icon className="size-[18px]" aria-hidden />
              {label}
            </Link>
          ),
        )}
      </nav>

      <div className="mt-6 flex min-h-0 flex-1 flex-col px-3">
        <Link
          href="/spaces"
          className="mb-1 px-3 text-micro font-semibold tracking-wide text-faint uppercase hover:text-text"
        >
          Spaces
        </Link>
        <nav
          aria-label="Spaces"
          className="flex min-h-0 flex-col gap-0.5 overflow-y-auto"
        >
          {spaces.isPending &&
            Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="mx-3 my-2 h-5" />
            ))}
          {spaces.isLoadingError && (
            <InlineError
              what="Spaces"
              onRetry={() => spaces.refetch()}
              className="px-3"
            />
          )}
          {spaces.data?.length === 0 && (
            <Link href="/spaces" className={linkClass(false)}>
              <Plus className="size-[18px]" aria-hidden /> Add a space
            </Link>
          )}
          {spaces.data?.map((space) => {
            const href = `/spaces/${space.id}`;
            return (
              <Link
                key={space.id}
                href={href}
                style={spaceStyle(space.color)}
                aria-current={isActive(pathname, href) ? "page" : undefined}
                // A board card dropped here moves to this space (sidebar-drop.ts).
                data-space-drop={space.id}
                data-space-name={space.name}
                className={cn(
                  linkClass(isActive(pathname, href)),
                  "data-[drop-over]:bg-space/15 data-[drop-over]:ring-2 data-[drop-over]:ring-space",
                )}
              >
                <span className="grid size-[18px] place-items-center">
                  <span className="size-2.5 rounded-full bg-space" />
                </span>
                <span className="truncate">{space.name}</span>
                <SpaceIcon icon={space.icon} className="ml-auto text-sm" />
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex items-center gap-2 border-t border-subtle px-4 py-3">
        <ThemeSwitch />
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          aria-label={online ? "Log out" : "Log out (needs a connection)"}
          disabled={!online}
          onClick={() => logout.mutate()}
        >
          <LogOut />
        </Button>
      </div>
    </aside>
  );
}

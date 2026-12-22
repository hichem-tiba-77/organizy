"use client";

import { cn } from "@/lib/utils";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActive, NAV } from "./nav";
import { useShell } from "./shell-context";

/** Phone navigation: Home, Today, (+ quick add), People, Spaces. */
export function BottomNav() {
  const pathname = usePathname();
  const { openQuickAdd } = useShell();
  const left = [NAV.home, NAV.today];
  const right = [NAV.people, NAV.spaces];

  const item = ({ href, label, icon: Icon }: (typeof left)[number]) => {
    const active =
      isActive(pathname, href) || (href === "/spaces" && pathname === "/ideas");
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-micro font-medium text-muted-text focus-visible:outline-none",
          active && "text-primary",
        )}
      >
        <span
          className={cn(
            "grid h-8 w-full max-w-14 place-items-center rounded-full ring-ring transition-colors group-focus-visible:ring-2",
            active && "bg-primary-soft",
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="max-w-full truncate">{label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-subtle bg-bg/90 pb-safe backdrop-blur-lg lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-stretch px-2">
        {left.map(item)}
        <div className="flex shrink-0 items-center justify-center px-1">
          <button
            type="button"
            onClick={() => openQuickAdd()}
            aria-label="Quick add"
            className="grid size-14 -translate-y-3 place-items-center rounded-2xl bg-primary text-primary-fg shadow-panel transition-transform focus-visible:ring-4 focus-visible:ring-ring/40 focus-visible:outline-none active:scale-95"
          >
            <Plus className="size-7" strokeWidth={2.25} />
          </button>
        </div>
        {right.map(item)}
      </div>
    </nav>
  );
}

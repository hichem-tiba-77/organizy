import { cn } from "@/lib/utils";

import { SearchButton } from "./search-button";

/** Page title (24 phone / 28 desktop), optional subtitle and actions. */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-6 flex flex-wrap items-start gap-x-3 gap-y-2",
        className,
      )}
    >
      {/* Basis: with large text the actions wrap under the title, not over it. */}
      <div className="min-w-0 flex-[1_1_7rem]">
        <h1 className="text-title font-semibold tracking-tight lg:text-title-lg">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-0.5 text-meta text-muted-text">{subtitle}</p>
        )}
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-1">
        {actions}
        {/* Phone: search and add-anything from every page (desktop: Ctrl+K). */}
        <SearchButton />
      </div>
    </header>
  );
}

/** Page content column with phone/desktop gutters. */
export function Page({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        // Phone: pb-24 leaves room so a toast (it sits above the bottom bar)
        // doesn't cover the last card or button (user test polish).
        // Desktop: every page starts at the same place beside the sidebar.
        "mx-auto w-full max-w-5xl px-4 pt-5 pb-24 lg:mx-0 lg:px-8 lg:pt-8 lg:pb-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

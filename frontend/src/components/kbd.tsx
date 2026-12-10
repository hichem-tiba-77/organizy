import { cn } from "@/lib/utils";

/** A keyboard key, e.g. <Kbd>N</Kbd>. One style everywhere. */
export function Kbd({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={cn(
        "inline-flex min-w-6 items-center justify-center rounded-md border border-strong bg-surface-sunken px-1.5 py-0.5 font-mono text-micro text-muted-text",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

"use client";

import "./globals.css";

/** Last resort: the root layout itself failed, so nothing else (theme,
 * providers) is available. Plain markup with the design tokens only. */
export default function GlobalError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="grid min-h-dvh place-items-center bg-bg p-6 text-text">
        <div className="max-w-xs text-center">
          <p className="font-medium">Organizy hit a problem</p>
          <p className="mt-1 text-meta text-muted-text">Your data is safe.</p>
          <button
            type="button"
            onClick={reset}
            className="mt-4 min-h-12 rounded-lg bg-primary px-5 font-medium text-primary-fg"
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}

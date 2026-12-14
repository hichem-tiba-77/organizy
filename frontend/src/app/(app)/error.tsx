"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Page } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";

/** A screen crashed while rendering. The shell (navigation) stays usable, and
 * the user can retry the screen or go Home instead of a raw error page. */
export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Page className="max-w-xl">
      <EmptyState
        icon={TriangleAlert}
        title="This screen hit a problem"
        hint="Your data is safe. Try again, or go back Home."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={reset}>Try again</Button>
            <Button variant="outline" asChild>
              <Link href="/">Go Home</Link>
            </Button>
          </div>
        }
        className="mt-10"
      />
    </Page>
  );
}

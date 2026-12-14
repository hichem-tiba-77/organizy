import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Page } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found" };

/** Unknown URL, or a task/person/space link that no longer exists. */
export default function NotFound() {
  return (
    <Page className="max-w-xl">
      <EmptyState
        icon={SearchX}
        title="Nothing here"
        hint="This page doesn't exist, or what it showed was deleted."
        action={
          <Button asChild>
            <Link href="/">Go Home</Link>
          </Button>
        }
        className="mt-16"
      />
    </Page>
  );
}

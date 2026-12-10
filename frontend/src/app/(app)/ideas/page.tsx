import type { Metadata } from "next";
import { Suspense } from "react";

import { IdeasSkeleton, IdeasView } from "@/features/ideas/ideas-view";

export const metadata: Metadata = { title: "Ideas" };

export default function IdeasPage() {
  // IdeasView reads ?space= / ?view= (useSearchParams): needs a Suspense boundary.
  return (
    <Suspense fallback={<IdeasSkeleton />}>
      <IdeasView />
    </Suspense>
  );
}

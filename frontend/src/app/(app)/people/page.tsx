import type { Metadata } from "next";
import { Suspense } from "react";

import { PeopleSkeleton, PeopleView } from "@/features/people/people-view";

export const metadata: Metadata = { title: "People" };

export default function PeoplePage() {
  // PeopleView reads its filters from the URL (useSearchParams): needs Suspense.
  return (
    <Suspense fallback={<PeopleSkeleton />}>
      <PeopleView />
    </Suspense>
  );
}

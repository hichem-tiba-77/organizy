import { Suspense } from "react";

import { PersonSkeleton } from "@/features/people/person-view";

import { PersonRoute } from "./route-view";

export default function PersonPage() {
  return (
    <Suspense fallback={<PersonSkeleton />}>
      <PersonRoute />
    </Suspense>
  );
}

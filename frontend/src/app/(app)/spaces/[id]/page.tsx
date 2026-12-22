import { Suspense } from "react";

import { SpaceSkeleton } from "@/features/spaces/space-view";

import { SpaceRoute } from "./route-view";

export default function SpacePage() {
  return (
    <Suspense fallback={<SpaceSkeleton />}>
      <SpaceRoute />
    </Suspense>
  );
}

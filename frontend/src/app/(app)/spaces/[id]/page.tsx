import { Suspense } from "react";

import { SpaceSkeleton, SpaceView } from "@/features/spaces/space-view";

export default async function SpacePage({ params }: PageProps<"/spaces/[id]">) {
  const { id } = await params;
  return (
    <Suspense fallback={<SpaceSkeleton />}>
      <SpaceView id={id} />
    </Suspense>
  );
}

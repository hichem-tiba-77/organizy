"use client";

import { SpaceView } from "@/features/spaces/space-view";
import { useRouteId } from "@/lib/route-id";

export function SpaceRoute() {
  const id = useRouteId();
  return <SpaceView key={id} id={id} />;
}

"use client";

import { PersonView } from "@/features/people/person-view";
import { useRouteId } from "@/lib/route-id";

export function PersonRoute() {
  const id = useRouteId();
  return <PersonView key={id} id={id} />;
}

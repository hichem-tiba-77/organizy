import type { Metadata } from "next";

import { SpacesView } from "@/features/spaces/spaces-view";

export const metadata: Metadata = { title: "Spaces" };

export default function SpacesPage() {
  return <SpacesView />;
}

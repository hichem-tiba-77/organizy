import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OpenSampleTask } from "./open-sample-task";

export const metadata: Metadata = { title: "Task panel preview · Organizy" };

// Dev-only: the /dev/preview "Task panel" frame lands here. Production answers 404.
export default function DevTaskPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={null}>
      <OpenSampleTask />
    </Suspense>
  );
}

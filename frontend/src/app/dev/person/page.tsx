import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OpenSamplePerson } from "./open-sample-person";

export const metadata: Metadata = { title: "Person preview · Organizy" };

// Dev-only: the /dev/preview "Person" frame lands here. Production answers 404.
export default function DevPersonPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={null}>
      <OpenSamplePerson />
    </Suspense>
  );
}

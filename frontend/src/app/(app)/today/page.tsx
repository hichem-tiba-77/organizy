import type { Metadata } from "next";
import { Suspense } from "react";

import { TodaySkeleton, TodayView } from "@/features/today/today-view";

export const metadata: Metadata = { title: "Today" };

export default function TodayPage() {
  // TodayView reads ?date= and ?task= (useSearchParams): needs a Suspense boundary.
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayView />
    </Suspense>
  );
}

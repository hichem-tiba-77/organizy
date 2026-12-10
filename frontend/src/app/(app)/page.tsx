import { Suspense } from "react";

import { HomeSkeleton, HomeView } from "@/features/home/home-view";

export default function HomePage() {
  // HomeView reads ?space= and ?task= (useSearchParams), which needs a Suspense boundary.
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeView />
    </Suspense>
  );
}

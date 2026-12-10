import { Suspense } from "react";

import { PersonSkeleton, PersonView } from "@/features/people/person-view";

export default async function PersonPage({
  params,
}: PageProps<"/people/[id]">) {
  const { id } = await params;
  return (
    <Suspense fallback={<PersonSkeleton />}>
      <PersonView id={id} />
    </Suspense>
  );
}

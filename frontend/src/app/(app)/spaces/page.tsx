import type { Metadata } from "next";
import { Shapes } from "lucide-react";

import { Page, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Spaces" };

export default function Placeholder() {
  return (
    <Page>
      <PageHeader title="Spaces" />
      <EmptyState
        icon={Shapes}
        title="Coming next"
        hint="The spaces list is built with the space page (step 5)."
      />
    </Page>
  );
}

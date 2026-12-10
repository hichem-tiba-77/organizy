import type { Metadata } from "next";
import { Lightbulb } from "lucide-react";

import { Page, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Ideas" };

export default function Placeholder() {
  return (
    <Page>
      <PageHeader title="Ideas" />
      <EmptyState
        icon={Lightbulb}
        title="Coming next"
        hint="The ideas inbox arrives in step 8."
      />
    </Page>
  );
}

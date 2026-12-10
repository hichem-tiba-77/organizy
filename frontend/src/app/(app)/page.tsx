import { House } from "lucide-react";

import { Page, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";

export default function HomePage() {
  return (
    <Page>
      <PageHeader title="Home" />
      <EmptyState
        icon={House}
        title="Coming next"
        hint="The dashboard is built in step 4."
      />
    </Page>
  );
}

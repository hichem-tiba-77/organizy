import type { Metadata } from "next";
import { Users } from "lucide-react";

import { Page, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "People" };

export default function Placeholder() {
  return (
    <Page>
      <PageHeader title="People" />
      <EmptyState
        icon={Users}
        title="Coming next"
        hint="People arrive in step 9."
      />
    </Page>
  );
}
